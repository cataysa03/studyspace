const crypto = require('crypto');

// 32 characters without look-alikes (no 0/O, 1/I). 32^6 = about one billion possible codes.
const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const LENGTH = 6;

// Random code typed at the door panel (BR21). Uses a cryptographically secure generator,
// because the code is the only proof of the booking at the door.
function generateCode() {
  let code = '';
  for (let i = 0; i < LENGTH; i += 1) code += ALPHABET[crypto.randomInt(ALPHABET.length)];
  return code;
}

module.exports = { generateCode, ALPHABET, LENGTH };
