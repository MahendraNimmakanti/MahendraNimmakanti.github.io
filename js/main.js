/* ============================================
   Main JavaScript — Dr. Mahendra Nimmakanti
   ============================================ */

(function () {
  'use strict';

  // ---- Navbar Shrink on Scroll ----
  const navbar = document.getElementById('mainNav');

  function handleNavbarShrink() {
    if (window.scrollY > 100) {
      navbar.classList.add('navbar-shrink');
    } else {
      navbar.classList.remove('navbar-shrink');
    }
  }

  window.addEventListener('scroll', handleNavbarShrink);
  handleNavbarShrink();

  // ---- Active Nav Highlighting via IntersectionObserver ----
  const sections = document.querySelectorAll('section[id]');
  const navLinks = document.querySelectorAll('#mainNav .nav-link');

  const navObserver = new IntersectionObserver(
    (entries) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) {
          const id = entry.target.getAttribute('id');
          navLinks.forEach((link) => {
            link.classList.toggle(
              'active',
              link.getAttribute('href') === '#' + id
            );
          });
        }
      });
    },
    {
      rootMargin: '-30% 0px -70% 0px',
    }
  );

  sections.forEach((section) => navObserver.observe(section));

  // ---- Smooth Scroll for Nav Links ----
  document.querySelectorAll('a[href^="#"]').forEach((anchor) => {
    anchor.addEventListener('click', function (e) {
      const target = document.querySelector(this.getAttribute('href'));
      if (!target) return;
      e.preventDefault();
      target.scrollIntoView({ behavior: 'smooth' });

      // Close mobile nav if open
      const navbarCollapse = document.getElementById('navbarNav');
      if (navbarCollapse.classList.contains('show')) {
        const bsCollapse = bootstrap.Collapse.getInstance(navbarCollapse);
        if (bsCollapse) bsCollapse.hide();
      }
    });
  });

  // ---- Fade-in on Scroll via IntersectionObserver ----
  const fadeElements = document.querySelectorAll('.fade-in');

  const fadeObserver = new IntersectionObserver(
    (entries) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) {
          entry.target.classList.add('visible');
          fadeObserver.unobserve(entry.target);
        }
      });
    },
    {
      threshold: 0.1,
      rootMargin: '0px 0px -50px 0px',
    }
  );

  fadeElements.forEach((el) => fadeObserver.observe(el));

  // ---- Scroll-to-Top Button ----
  const scrollTopBtn = document.getElementById('scrollTopBtn');

  window.addEventListener('scroll', function () {
    if (window.scrollY > 500) {
      scrollTopBtn.classList.add('visible');
    } else {
      scrollTopBtn.classList.remove('visible');
    }
  });

  scrollTopBtn.addEventListener('click', function () {
    window.scrollTo({ top: 0, behavior: 'smooth' });
  });

  // ---- Research Lightbox ----
  const lightbox = document.getElementById('researchLightbox');
  const lightboxImg = document.getElementById('lightboxImg');

  if (lightbox) {
    document.querySelectorAll('.research-card-img').forEach(function (imgContainer) {
      imgContainer.addEventListener('click', function () {
        const card = this.closest('.research-card');
        const fullSrc = card.getAttribute('data-full');
        if (fullSrc) {
          lightboxImg.src = fullSrc;
          lightbox.classList.add('active');
          document.body.style.overflow = 'hidden';
        }
      });
    });

    lightbox.addEventListener('click', function (e) {
      if (e.target === lightbox || e.target.classList.contains('research-lightbox-close')) {
        lightbox.classList.remove('active');
        document.body.style.overflow = '';
        lightboxImg.src = '';
      }
    });

    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && lightbox.classList.contains('active')) {
        lightbox.classList.remove('active');
        document.body.style.overflow = '';
        lightboxImg.src = '';
      }
    });
  }
})();

/* ---------- Hero background video ----------
   Load the 12 MB NASA cloud loop (1080p) only where it is cheap and welcome:
   screens >= 768px, no "reduce motion" preference, no data-saver.
   Everyone else keeps the still poster frame. */
(function () {
  const v = document.querySelector('.hero-video');
  if (!v) return;
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const saveData = navigator.connection && navigator.connection.saveData;
  if (reduce || saveData || window.innerWidth < 768) return;
  v.src = v.dataset.src;
  v.play().catch(() => {});            // autoplay blocked -> poster stays
  // Pause when the hero scrolls out of view (saves CPU/battery).
  if ('IntersectionObserver' in window) {
    new IntersectionObserver(([e]) => { e.isIntersecting ? v.play().catch(() => {}) : v.pause(); })
      .observe(v);
  }
})();
