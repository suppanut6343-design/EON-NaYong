import { useCallback, useEffect, useRef, useState } from 'react'
import { supabase } from './supabase'

let seq = 0

// Runs `load` now, then again whenever one of `tables` changes (Supabase Realtime).
// Public pages listen to `dashboard_ticks`, which carries no personal data.
export function useLive(load, tables = ['dashboard_ticks'], deps = []) {
  const [data, setData] = useState(null)
  const [error, setError] = useState(null)
  const [live, setLive] = useState(false)
  const timer = useRef(null)

  // eslint-disable-next-line react-hooks/exhaustive-deps
  const run = useCallback(async () => {
    try { setData(await load()); setError(null) } catch (e) { setError(e.message || String(e)) }
  }, deps)

  useEffect(() => {
    run()
    const ch = supabase.channel(`live-${++seq}`)
    tables.forEach((t) =>
      ch.on('postgres_changes', { event: '*', schema: 'public', table: t }, () => {
        clearTimeout(timer.current)
        timer.current = setTimeout(run, 400) // collapse bursts (e.g. an Excel import)
      }),
    )
    ch.subscribe((s) => setLive(s === 'SUBSCRIBED'))
    const poll = setInterval(run, 5 * 60 * 1000) // safety net if the socket drops
    return () => { clearInterval(poll); clearTimeout(timer.current); supabase.removeChannel(ch) }
  }, [run]) // eslint-disable-line react-hooks/exhaustive-deps

  return { data, error, live, reload: run }
}
