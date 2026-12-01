import { open, tick } from './core.mjs'
const db = open()
const timer = setInterval(() => {
  try {
    for (let count = 0; count < 100 && tick(db); count++) {}
  } catch (error) {
    console.error('Worker transaction failed', error.code ?? 'unknown')
  }
}, 400)
for (const signal of ['SIGTERM','SIGINT']) process.on(signal, () => {
  clearInterval(timer)
  db.close()
})
