// <site-header>: brand and navigation; the links depend on the signed-in user's role.
import { api } from '../api.js';
import { currentUser, esc } from '../dom.js';

const LINKS = {
  visitor: [['home.html', 'Find a room'], ['door_panel.html', 'Door panels'], ['sign_in.html', 'Sign in'], ['sign_up.html', 'Create account']],
  student: [['home.html', 'Find a room'], ['account.html', 'My bookings'], ['door_panel.html', 'Door panels']],
  admin: [['home.html', 'Find a room'], ['account.html', 'My bookings'], ['dashboard.html', 'Dashboard'], ['door_panel.html', 'Door panels']],
};

class SiteHeader extends HTMLElement {
  async connectedCallback() {
    this.render(null);
    this.render(await currentUser());
  }

  render(user) {
    const page = location.pathname.split('/').pop() || 'home.html';
    const links = LINKS[user?.role ?? 'visitor']
      .map(([href, label]) => `<a href="${href}" ${href === page ? 'aria-current="page"' : ''}>${label}</a>`)
      .join('');
    this.innerHTML = `
      <header class="site-header">
        <div class="container site-header__inner">
          <a class="brand" href="home.html"><img src="assets/logo.svg" alt="">StudySpace</a>
          <button type="button" class="btn btn--ghost nav-toggle" aria-expanded="false" aria-controls="site-nav">Menu</button>
          <nav class="nav" id="site-nav" aria-label="Main">
            ${links}
            ${user ? `<span class="nav__user">${esc(user.username)} · ${user.role}</span><button type="button" data-sign-out>Sign out</button>` : ''}
          </nav>
        </div>
      </header>`;
    const toggle = this.querySelector('.nav-toggle');
    const nav = this.querySelector('.nav');
    toggle.addEventListener('click', () => {
      const open = nav.dataset.open !== 'true';
      nav.dataset.open = String(open);
      toggle.setAttribute('aria-expanded', String(open));
    });
    this.querySelector('[data-sign-out]')?.addEventListener('click', async () => {
      await api.signOut();
      location.href = 'home.html';
    });
  }
}

customElements.define('site-header', SiteHeader);
