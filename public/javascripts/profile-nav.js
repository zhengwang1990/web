// Highlight the profile being viewed in the navigation bar
(function() {
  var nav = document.querySelector('.profile-nav');
  if (!nav) return;
  var links = Array.from(nav.querySelectorAll('a'));
  var cards = links.map(a => document.getElementById(a.hash.slice(1)));
  var current = null;

  function update() {
    // the last card whose top has passed just below the bar
    var line = nav.offsetHeight * 2;
    var index = cards.findLastIndex(card => card.getBoundingClientRect().top <= line);
    // a short last card may never reach the top
    if (window.scrollY > 0 && window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 2) {
      index = cards.length - 1;
    }
    var link = links[index] || null;
    if (link === current) return;
    if (current) current.classList.remove('active');
    current = link;
    if (link) {
      link.classList.add('active');
      // keep the highlighted name visible when the bar scrolls sideways
      nav.scrollTo({left: link.offsetLeft - (nav.clientWidth - link.offsetWidth) / 2, behavior: 'smooth'});
    }
  }

  // Scroll to the profile without adding #profile-... to the URL
  links.forEach(function(link, i) {
    link.addEventListener('click', function(e) {
      if (e.ctrlKey || e.metaKey || e.shiftKey) return;  // open in new tab/window
      e.preventDefault();
      cards[i].scrollIntoView();
    });
  });

  window.addEventListener('scroll', update, {passive: true});
  window.addEventListener('resize', update);
  update();
})();
