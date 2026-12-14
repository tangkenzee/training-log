// A note from the developer.
export function render(el) {
  el.innerHTML = `
    <div class="about">
      <div class="page-head"><div><h1>About</h1><div class="muted">A note from the person who made this.</div></div></div>

      <article class="card about-note">
        <div class="about-wave" aria-hidden="true">👋</div>
        <p class="about-hi">Hi there!</p>
        <p>If you’re looking at this, then we probably know each other, and I wanna say thanks for giving it a shot.</p>
        <p>Please lemme know if there’s something wrong, or if you wanna see a specific feature. Just message me.</p>
        <p>Lowkey, I’m just building this for fun.</p>
        <p class="about-sign">The developer</p>
      </article>

      <section class="about-more muted small">
        <p>Training Log is free and has no ads. Your runs stay in your browser and your own Google Drive. <a href="privacy.html">Privacy policy</a></p>
        <p>Found a bug and know your way around GitHub? You can also <a href="https://github.com/tangkenzee/training-log/issues" target="_blank" rel="noopener">report it there</a>.</p>
      </section>
    </div>`;
}
