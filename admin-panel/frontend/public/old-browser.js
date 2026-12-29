/*
 * A till with Windows 10 of 2016-2017 opens the cabinet in the old Edge, which cannot run our code: the pharmacist saw
 * a white page (Кызылжарская 19, 29.12.2026, INK-817). This file is plain ES5 and says what to do instead.
 * It runs before the app and stays silent in every browser that starts it.
 */
(function () {
  'use strict'

  var shown = false

  function add(parent, tag, text, css) {
    var node = document.createElement(tag)
    node.appendChild(document.createTextNode(text))
    node.style.cssText = css
    parent.appendChild(node)
    return node
  }

  function show() {
    var root = document.getElementById('root')
    if (shown || !root || root.firstChild) return
    shown = true
    var box = document.createElement('div')
    box.id = 'old-browser'
    box.setAttribute('role', 'alert')
    box.style.cssText =
      'max-width:560px;margin:48px auto;padding:0 20px;font:16px/1.5 "Segoe UI",Arial,sans-serif;color:#1f2937'
    add(box, 'h1', 'Этот браузер устарел', 'font-size:24px;line-height:1.3;margin:0 0 12px')
    add(box, 'p', 'Страница ePharm в нём не откроется. Это не поломка кассы и не интернет.', 'margin:0 0 20px')
    add(box, 'p', 'Как войти:', 'font-weight:600;margin:0 0 8px')
    var list = document.createElement('ol')
    list.style.cssText = 'margin:0;padding-left:22px'
    var line = 'margin:0 0 8px'
    add(list, 'li', 'С телефона: откройте epharm.inkar.kz/learn и войдите по номеру телефона и паролю.', line)
    add(list, 'li', 'Пароля ещё нет: задайте номер и пароль в окошке ePharm на кассе.', line)
    add(list, 'li', 'На этом компьютере: откройте epharm.inkar.kz/learn в Google Chrome, если он есть.', line)
    box.appendChild(list)
    root.appendChild(box)
  }

  function ready(run) {
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', run)
    else run()
  }

  // No module scripts at all (Edge 15 and older, Internet Explorer): the app is never even requested.
  if (!('noModule' in document.createElement('script'))) {
    ready(show)
    return
  }

  // Modules are there, but the code of the app does not parse (Edge 16-18, old Chrome).
  window.addEventListener('error', function (event) {
    var name = event.error && event.error.name
    if (name === 'SyntaxError' || /syntax ?error/i.test(event.message || '')) ready(show)
  })
})()
