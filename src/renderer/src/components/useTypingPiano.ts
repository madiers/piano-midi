import { useEffect, useMemo } from 'react'
import { useAppStore } from '../store/appStore'

const keys = 'zsxdcvgbhnjmq2w3er5t6y7ui'

export function useTypingPiano(low: number) {
  const virtual = useAppStore(s => s.virtualKey)
  const release = useAppStore(s => s.releaseVirtual)
  useEffect(() => {
    const play = (event: KeyboardEvent): void => {
      const down = event.type === 'keydown'
      if (down && (event.repeat || event.altKey || event.metaKey || event.ctrlKey ||
          (event.target instanceof HTMLElement && event.target.matches('input, select, textarea, [contenteditable]')))) return
      const code = event.code.match(/^(?:Key|Digit)([A-Z0-9])$/)?.[1] ?? event.key
      const index = keys.indexOf(code.toLowerCase())
      if (index < 0 || code.length !== 1) return
      event.preventDefault()
      virtual(low + index, down, 'typing')
    }
    window.addEventListener('keydown', play)
    window.addEventListener('keyup', play)
    return () => {
      window.removeEventListener('keydown', play)
      window.removeEventListener('keyup', play)
      release()
    }
  }, [low, virtual, release])

  return useMemo(() => new Map(Array.from(keys, (key, i) => [low + i, key.toUpperCase()])), [low])
}
