import WebSocket from 'ws'
const ws = new WebSocket('ws://localhost:8787/ws')
ws.on('open', () => ws.send(JSON.stringify({ t: 'hello', client: 'mirror' })))
ws.on('message', d => { const m = JSON.parse(String(d)); if (m.t === 'screen') { console.log(m.screen.layout, '|', m.screen.boxes.map((b: any) => b.content ?? b.items?.join('/')).join(' | ')); process.exit(0) } })
