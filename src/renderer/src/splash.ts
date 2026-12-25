import { APP_NAME, logoSvg } from '../../shared/brand.ts'
import './splash.css'

const el = (id: string): HTMLElement => document.getElementById(id)!

el('logo').innerHTML = logoSvg()
el('name').textContent = APP_NAME

window.navira.on('boot', ({ text, percent, done }) => {
  el('status').textContent = text
  el('bar').style.width = `${percent}%`
  el('bar').parentElement!.setAttribute('aria-valuenow', String(percent))
  document.querySelector('.card')!.classList.toggle('done', done)
})
