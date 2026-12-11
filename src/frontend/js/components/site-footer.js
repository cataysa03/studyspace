// <site-footer>
class SiteFooter extends HTMLElement {
  connectedCallback() {
    this.innerHTML = `
      <footer class="site-footer">
        <div class="container row row--between">
          <span>StudySpace · university study room reservations · ${new Date().getFullYear()}</span>
          <span>Questions? Ask at the library desk.</span>
        </div>
      </footer>`;
  }
}

customElements.define('site-footer', SiteFooter);
