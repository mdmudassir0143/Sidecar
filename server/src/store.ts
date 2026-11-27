import { DatabaseSync } from 'node:sqlite'
import type { ArmedRule, Decision, LogEntry, PriceAlert } from '@sidecar/shared'

export class Store {
  private db: DatabaseSync

  constructor(path: string) {
    this.db = new DatabaseSync(path)
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS log (seq INTEGER PRIMARY KEY AUTOINCREMENT, at INTEGER, json TEXT);
      CREATE TABLE IF NOT EXISTS rules (id TEXT PRIMARY KEY, expires_at INTEGER, fired_at INTEGER, disarmed INTEGER DEFAULT 0, json TEXT);
      CREATE TABLE IF NOT EXISTS decisions (id TEXT PRIMARY KEY, status TEXT, json TEXT);
      CREATE TABLE IF NOT EXISTS settings (k TEXT PRIMARY KEY, v TEXT);
      CREATE TABLE IF NOT EXISTS alerts (id TEXT PRIMARY KEY, created_at INTEGER, json TEXT);
    `)
  }

  log(e: LogEntry): void {
    this.db.prepare('INSERT INTO log (at, json) VALUES (?, ?)').run(e.at, JSON.stringify(e))
  }

  recentLog(n: number): LogEntry[] {
    const rows = this.db.prepare('SELECT json FROM log ORDER BY seq DESC LIMIT ?').all(n) as { json: string }[]
    return rows.map(r => JSON.parse(r.json))
  }

  saveRule(r: ArmedRule): void {
    this.db
      .prepare('INSERT OR REPLACE INTO rules (id, expires_at, fired_at, json) VALUES (?, ?, ?, ?)')
      .run(r.id, r.expiresAt, r.firedAt, JSON.stringify(r))
  }

  activeRules(now: number): ArmedRule[] {
    const rows = this.db
      .prepare('SELECT json FROM rules WHERE disarmed = 0 AND fired_at IS NULL AND expires_at > ? ORDER BY rowid')
      .all(now) as { json: string }[]
    return rows.map(r => JSON.parse(r.json))
  }

  /** Every rule armed in the current away session, including fired ones (for summaries and the mirror). */
  sessionRules(): ArmedRule[] {
    const rows = this.db.prepare('SELECT json, fired_at FROM rules WHERE disarmed = 0 ORDER BY rowid').all() as { json: string; fired_at: number | null }[]
    return rows.map(r => ({ ...JSON.parse(r.json), firedAt: r.fired_at }))
  }

  markRuleFired(id: string, at: number): void {
    this.db.prepare('UPDATE rules SET fired_at = ? WHERE id = ? AND fired_at IS NULL').run(at, id)
  }

  disarmAll(): void {
    this.db.prepare('UPDATE rules SET disarmed = 1').run()
  }

  saveDecision(d: Decision): void {
    this.db.prepare('INSERT OR REPLACE INTO decisions (id, status, json) VALUES (?, ?, ?)').run(d.id, d.status, JSON.stringify(d))
  }

  /** Atomically closes an open decision. Returns true only for the first caller. */
  closeDecision(id: string, status: Decision['status'], by: Decision['closedBy'], note: string): boolean {
    const row = this.db.prepare("SELECT json FROM decisions WHERE id = ? AND status = 'open'").get(id) as { json: string } | undefined
    if (!row) return false
    const d: Decision = { ...JSON.parse(row.json), status, closedBy: by, note }
    const r = this.db
      .prepare("UPDATE decisions SET status = ?, json = ? WHERE id = ? AND status = 'open'")
      .run(status, JSON.stringify(d), id)
    return r.changes === 1
  }

  openDecisions(): Decision[] {
    const rows = this.db.prepare("SELECT json FROM decisions WHERE status = 'open' ORDER BY rowid").all() as { json: string }[]
    return rows.map(r => JSON.parse(r.json))
  }

  getDecision(id: string): Decision | null {
    const row = this.db.prepare('SELECT json FROM decisions WHERE id = ?').get(id) as { json: string } | undefined
    return row ? JSON.parse(row.json) : null
  }

  saveAlert(a: PriceAlert): void {
    this.db.prepare('INSERT OR REPLACE INTO alerts (id, created_at, json) VALUES (?, ?, ?)').run(a.id, a.createdAt, JSON.stringify(a))
  }

  /** Newest first. */
  alerts(): PriceAlert[] {
    const rows = this.db.prepare('SELECT json FROM alerts ORDER BY created_at DESC, rowid DESC').all() as { json: string }[]
    return rows.map(r => JSON.parse(r.json))
  }

  deleteAlert(id: string): boolean {
    return Number(this.db.prepare('DELETE FROM alerts WHERE id = ?').run(id).changes) > 0
  }

  getSetting(k: string): string | null {
    const row = this.db.prepare('SELECT v FROM settings WHERE k = ?').get(k) as { v: string } | undefined
    return row?.v ?? null
  }

  setSetting(k: string, v: string): void {
    this.db.prepare('INSERT OR REPLACE INTO settings (k, v) VALUES (?, ?)').run(k, v)
  }
}
