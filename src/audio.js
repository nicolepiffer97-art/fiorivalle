const PENTA = [146.83, 164.81, 196, 220, 261.63, 329.63]

export function createAudio() {
  let ctx = null
  let master = null
  let waterGain = null
  let enabled = false
  let birdIn = 3
  let pluckIn = 5

  function ensure() {
    if (ctx) return
    const AC = window.AudioContext || window.webkitAudioContext
    if (!AC) return
    ctx = new AC()
    master = ctx.createGain()
    master.gain.value = 0
    master.connect(ctx.destination)

    const filter = ctx.createBiquadFilter()
    filter.type = 'lowpass'
    filter.frequency.value = 520
    filter.connect(master)

    for (const [freq, detune] of [[146.83, -6], [220, 5], [329.63, -3]]) {
      const osc = ctx.createOscillator()
      osc.type = 'sine'
      osc.frequency.value = freq
      osc.detune.value = detune
      const gain = ctx.createGain()
      gain.gain.value = 0.018
      osc.connect(gain)
      gain.connect(filter)
      osc.start()
    }

    const length = ctx.sampleRate * 2
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate)
    const data = buffer.getChannelData(0)
    for (let i = 0; i < length; i++) data[i] = Math.random() * 2 - 1
    const noise = ctx.createBufferSource()
    noise.buffer = buffer
    noise.loop = true
    const band = ctx.createBiquadFilter()
    band.type = 'bandpass'
    band.frequency.value = 700
    band.Q.value = 0.7
    waterGain = ctx.createGain()
    waterGain.gain.value = 0
    noise.connect(band)
    band.connect(waterGain)
    waterGain.connect(master)
    noise.start()
  }

  function setEnabled(on) {
    enabled = on
    if (on) {
      ensure()
      if (ctx?.state === 'suspended') ctx.resume()
      master?.gain.setTargetAtTime(0.45, ctx.currentTime, 0.4)
    } else if (master && ctx) {
      master.gain.setTargetAtTime(0, ctx.currentTime, 0.2)
    }
  }

  function tone(freq, dur, type, gainValue) {
    if (!enabled || !ctx) return
    const osc = ctx.createOscillator()
    const gain = ctx.createGain()
    osc.type = type
    osc.frequency.value = freq
    gain.gain.setValueAtTime(gainValue, ctx.currentTime)
    gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + dur)
    osc.connect(gain)
    gain.connect(master)
    osc.start()
    osc.stop(ctx.currentTime + dur + 0.02)
  }

  function blip(noiseLike) {
    if (!enabled || !ctx) return
    const osc = ctx.createOscillator()
    const gain = ctx.createGain()
    osc.type = noiseLike ? 'triangle' : 'sine'
    osc.frequency.value = noiseLike ? 180 : 520
    gain.gain.setValueAtTime(noiseLike ? 0.03 : 0.04, ctx.currentTime)
    gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + (noiseLike ? 0.09 : 0.18))
    osc.connect(gain)
    gain.connect(master)
    osc.start()
    osc.stop(ctx.currentTime + 0.2)
  }

  return {
    get enabled() {
      return enabled
    },
    setEnabled,
    update(game, dt) {
      if (!enabled || !ctx || !waterGain) return
      const amount = Math.max(0, Math.min(1, (game.stats.channel || 0) / 28))
      waterGain.gain.setTargetAtTime(amount * 0.05, ctx.currentTime, 0.4)
      const phase = game.clock ? (game.clock % 42) / 42 : 0.3
      const day = phase > 0.14 && phase < 0.72
      const season = Math.floor(game.clock / 42) % 12
      birdIn -= dt
      pluckIn -= dt
      if (day && season < 6 && birdIn <= 0) {
        birdIn = 5 + Math.random() * 7
        tone(1400 + Math.random() * 800, 0.12, 'sine', 0.02)
        setTimeout(() => tone(1600 + Math.random() * 700, 0.14, 'sine', 0.015), 140)
      }
      if (pluckIn <= 0) {
        pluckIn = 7 + Math.random() * 8
        tone(PENTA[Math.floor(Math.random() * PENTA.length)], 1.4, 'triangle', 0.025)
      }
    },
    dig() {
      blip(true)
    },
    place() {
      tone(523.25, 0.2, 'sine', 0.04)
    },
    chime() {
      tone(523.25, 0.35, 'sine', 0.045)
      setTimeout(() => tone(659.25, 0.5, 'sine', 0.04), 120)
    },
    undo() {
      tone(392, 0.12, 'sine', 0.03)
    }
  }
}
