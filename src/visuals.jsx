import React, { useEffect, useRef } from 'react'
import { X } from 'lucide-react'
import { initials } from './data'
import { useLanguage } from './language'

export function Brand() {
  const { t } = useLanguage()
  return <div className="brand"><img className="brand-mark" src={`${import.meta.env.BASE_URL}pilana-mark.png`} width="43" height="43" alt="" /><span><strong>{t('CHC Pilana')}</strong><small>{t('Staff Attendance')}</small></span></div>
}

const tones = ['violet', 'blue', 'rose', 'amber', 'teal', 'sky']

export function Avatar({ person, index }) {
  const { personName } = useLanguage()
  const tone = index ?? Array.from(person.full_name).reduce((sum, letter) => sum + letter.codePointAt(0), 0)
  return <span className={`avatar ${tones[tone % tones.length]}`} aria-hidden="true">{initials(personName(person))}</span>
}

export function Dialog({ title, children, onClose, locked = false, wide = false, fullScreen = false }) {
  const { t } = useLanguage()
  const ref = useRef(null)
  useEffect(() => {
    const dialog = ref.current
    const trigger = document.activeElement
    dialog.showModal()
    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      dialog.close()
      document.body.style.overflow = previousOverflow
      if (trigger?.isConnected) trigger.focus({ preventScroll: true })
    }
  }, [])
  return <dialog ref={ref} className={`dialog${wide ? ' dialog-wide' : ''}${fullScreen ? ' dialog-fullscreen' : ''}`} aria-label={title} onCancel={(event) => { event.preventDefault(); if (!locked) onClose() }} onClick={(event) => { if (event.target === event.currentTarget && !locked) onClose() }}>
    <section className="dialog-content">
      <header className="dialog-header"><h2>{title}</h2><button type="button" className="icon-button" aria-label={t('Close dialog')} disabled={locked} onClick={onClose}><X size={21} /></button></header>
      {children}
    </section>
  </dialog>
}

export function drawCampus(ctx, width, height, sample = '') {
  ctx.clearRect(0, 0, width, height)
  ctx.save()
  ctx.scale(width / 510, height / 245)
  if (sample) {
    ctx.fillStyle = '#142b4e'
    ctx.fillRect(0, 0, 510, 245)
  }
  const line = (points, color = '#4275b1', weight = 1.2) => {
    ctx.beginPath()
    points.forEach(([x, y], i) => i ? ctx.lineTo(x, y) : ctx.moveTo(x, y))
    ctx.strokeStyle = color
    ctx.lineWidth = weight
    ctx.stroke()
  }
  const rect = (x, y, w, h, fill = '#183459', stroke = '#487eae') => {
    ctx.fillStyle = fill
    ctx.fillRect(x, y, w, h)
    ctx.strokeStyle = stroke
    ctx.lineWidth = 1.1
    ctx.strokeRect(x, y, w, h)
  }
  for (let i = 0; i < 285; i += 22) {
    ctx.beginPath()
    ctx.ellipse(346, 152, 107 + i, 37 + i * .44, -.22, Math.PI, Math.PI * 1.95)
    ctx.lineWidth = .8
    ctx.strokeStyle = 'rgba(101, 164, 225, .15)'
    ctx.stroke()
  }
  const tree = (x, y, scale) => {
    ctx.save()
    ctx.translate(x, y)
    ctx.scale(scale, scale)
    ctx.beginPath()
    ctx.moveTo(0, 0)
    ctx.bezierCurveTo(-33, -8, -20, -36, -10, -41)
    ctx.bezierCurveTo(-10, -60, 9, -58, 14, -39)
    ctx.bezierCurveTo(30, -29, 29, -4, 0, 0)
    ctx.fillStyle = '#19395d'
    ctx.fill()
    ctx.strokeStyle = '#3d789a'
    ctx.stroke()
    line([[0, 22], [0, -32]], '#548dac')
    line([[-11, -18], [0, -7], [10, -19]], '#548dac')
    ctx.restore()
  }
  tree(79, 188, .85)
  tree(454, 185, .92)
  tree(486, 197, .67)
  line([[46, 205], [456, 205], [490, 212], [90, 212]], '#355f91')
  line([[101, 218], [465, 218]], '#31557f')
  rect(112, 115, 122, 89)
  rect(321, 115, 111, 89)
  rect(108, 110, 322, 8, '#24466e')
  line([[432, 115], [449, 126], [449, 204], [431, 204]], '#4f82b0')
  line([[430, 110], [449, 123], [432, 123]], '#4f82b0')
  for (const x of [126, 153, 180, 333, 361, 389]) {
    for (const y of [130, 162]) {
      rect(x, y, 16, 22, '#234d75', '#5790be')
      line([[x + 8, y], [x + 8, y + 22]], '#4885ae', .8)
      line([[x, y + 10], [x + 16, y + 10]], '#4885ae', .8)
    }
  }
  rect(208, 87, 119, 117, '#234367', '#679ac8')
  rect(202, 80, 131, 9, '#335982', '#679ac8')
  rect(248, 98, 37, 28, '#183a63', '#6ba4d1')
  line([[267, 105], [267, 119]], '#86def0', 3.5)
  line([[260, 112], [274, 112]], '#86def0', 3.5)
  rect(219, 137, 97, 11, '#3a7397', '#79b5d1')
  rect(228, 148, 79, 54, '#173653', '#83a9c8')
  for (const x of [228, 246, 267, 288, 306]) line([[x, 149], [x, 201]], '#6195bc')
  line([[229, 168], [306, 168]], '#6195bc')
  line([[222, 202], [313, 202], [324, 211], [208, 211], [222, 202]], '#82b3d3')
  line([[213, 207], [319, 207]], '#608caf')
  for (const [x, y] of [[134, 80], [371, 57], [420, 86], [473, 102], [163, 65], [339, 45]]) {
    line([[x - 3, y], [x + 3, y]], '#73a6d0', .85)
    line([[x, y - 3], [x, y + 3]], '#73a6d0', .85)
  }
  if (sample) {
    ctx.font = '600 13px system-ui'
    ctx.fillStyle = '#eef6fc'
    ctx.fillText(sample, 19, 27)
  }
  ctx.restore()
}

export function CampusArt() {
  const ref = useRef(null)
  useEffect(() => {
    const canvas = ref.current
    drawCampus(canvas.getContext('2d'), canvas.width, canvas.height)
  }, [])
  return <canvas className="campus-art" ref={ref} width="1020" height="490" aria-hidden="true" />
}
