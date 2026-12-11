const express = require('express');
const { requireAdmin, isAdmin } = require('../middleware/auth');
const { parse, z, key, keyParam, localDate } = require('../validation');
const rooms = require('../services/rooms');

const router = express.Router();

// ?amenities=1,3 -> [1, 3]
const keyList = z.string().optional()
  .transform((value) => (value ? value.split(',').filter(Boolean) : []))
  .pipe(z.array(key).max(20));

const listSchema = z.object({
  min_capacity: z.coerce.number().int().min(1).max(50).default(1),
  amenities: keyList,
  all: z.enum(['true', 'false']).optional(),
});

const roomSchema = z.object({
  code: z.string().trim().toUpperCase().pipe(z.string().regex(/^[A-Z0-9-]{2,12}$/, '2-12 letters, digits or dashes')),
  name: z.string().trim().min(1).max(100),
  floor: z.number().int().min(-5).max(50).default(0),
  capacity: z.number().int().min(1).max(50),
  description: z.string().trim().max(1000).default(''),
  is_active: z.boolean().default(true),
  amenity_keys: z.array(key).max(20).default([]),
});

// Public catalogue; admins may ask for inactive rooms as well (?all=true).
router.get('/rooms', async (req, res) => {
  const params = parse(listSchema, req.query);
  res.json(await rooms.listRooms({
    minCapacity: params.min_capacity,
    amenityKeys: params.amenities,
    includeInactive: params.all === 'true' && isAdmin(req.user),
  }));
});

router.post('/rooms', requireAdmin, async (req, res) => {
  res.status(201).json(await rooms.saveRoom(null, parse(roomSchema, req.body)));
});

router.put('/rooms/:room_key', requireAdmin, async (req, res) => {
  const { room_key: roomKey } = parse(keyParam('room_key'), req.params);
  res.json(await rooms.saveRoom(roomKey, parse(roomSchema, req.body)));
});

router.delete('/rooms/:room_key', requireAdmin, async (req, res) => {
  const { room_key: roomKey } = parse(keyParam('room_key'), req.params);
  await rooms.deleteRoom(roomKey);
  res.status(204).end();
});

router.get('/rooms/:room_key/availability', async (req, res) => {
  const { room_key: roomKey } = parse(keyParam('room_key'), req.params);
  const { date } = parse(z.object({ date: localDate }), req.query);
  res.json(await rooms.availability(roomKey, date));
});

router.get('/amenities', async (req, res) => {
  res.json(await rooms.listAmenities());
});

module.exports = router;
