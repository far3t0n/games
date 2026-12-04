// games-nav.js — общий модуль навигации
(function() {
    const el = document.createElement('div');
    el.style.cssText = 'margin-bottom:12px;font-family:inherit;font-size:14px;';
    el.innerHTML = '<a href="../" style="color:inherit;text-decoration:none;">← games</a>';
    document.body.insertBefore(el, document.body.firstChild);
})();
