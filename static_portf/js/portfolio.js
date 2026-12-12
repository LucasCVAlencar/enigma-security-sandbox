const portfolioFigures = document.querySelectorAll('.portfolio-grid figure');

if (portfolioFigures.length && 'IntersectionObserver' in window) {
  document.documentElement.classList.add('js');

  const portfolioObserver = new IntersectionObserver((entries, observer) => {
    entries.forEach((entry) => {
      if (!entry.isIntersecting) return;
      entry.target.classList.add('is-visible');
      observer.unobserve(entry.target);
    });
  }, { threshold: 0.12 });

  portfolioFigures.forEach((figure) => portfolioObserver.observe(figure));
}
