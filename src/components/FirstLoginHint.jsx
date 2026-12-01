import { useEffect, useState } from 'react'
import { X } from 'lucide-react'
import { cn } from '@/lib/utils'

const PENDING_PREFIX = 'tixelise.first-login-hint.pending.v1'
const SEEN_PREFIX = 'tixelise.first-login-hint.seen.v1'

function identityKey({ username, role, tenant }) {
  const tenantCode = typeof tenant === 'string' ? tenant : tenant?.code
  return [String(username || '').trim().toLowerCase(), String(role || ''), String(tenantCode || '')].join('::')
}

function storageKey(prefix, identity) {
  return `${prefix}.${encodeURIComponent(identity)}`
}

export function queueFirstLoginHint({ username, role, tenant }) {
  if (role !== 'tenant_admin') return

  const identity = identityKey({ username, role, tenant })
  if (!String(username || '').trim()) return

  try {
    const seenKey = storageKey(SEEN_PREFIX, identity)
    if (localStorage.getItem(seenKey)) return
    localStorage.setItem(seenKey, '1')
    localStorage.setItem(storageKey(PENDING_PREFIX, identity), '1')
  } catch {
    return
  }
}

function takeFirstLoginHint({ username, role, tenant }) {
  const identity = identityKey({ username, role, tenant })
  if (!String(username || '').trim()) return false

  try {
    const pendingKey = storageKey(PENDING_PREFIX, identity)
    if (localStorage.getItem(pendingKey) !== '1') return false
    localStorage.removeItem(pendingKey)
    return true
  } catch {
    return false
  }
}

export default function FirstLoginHint({ session }) {
  const [visible, setVisible] = useState(false)
  const username = session?.username
  const role = session?.role
  const tenant = typeof session?.tenant === 'string' ? session.tenant : session?.tenant?.code

  useEffect(() => {
    if (takeFirstLoginHint({ username, role, tenant })) setVisible(true)
  }, [username, role, tenant])

  if (!visible) return null

  return (
    <div
      role="dialog"
      aria-label="Password tip"
      aria-modal="false"
      className={cn(
        'absolute left-0 top-full z-50 mt-2 w-[min(17rem,calc(100vw-2rem))] rounded-[14px] border border-white/20 bg-primary px-3.5 py-3 text-primary-foreground shadow-2xl',
        'animate-in fade-in-0 slide-in-from-top-1',
      )}
    >
      <span
        aria-hidden="true"
        className="absolute -top-1 left-3.5 h-2 w-2 rotate-45 border-l border-t border-white/20 bg-primary"
      />
      <div className="relative flex items-start gap-2">
        <p className="flex-1 text-[13px] font-semibold leading-5">You can change your password here.</p>
        <button
          type="button"
          aria-label="Dismiss password tip"
          onClick={() => setVisible(false)}
          className="grid h-6 w-6 shrink-0 place-items-center rounded-md text-primary-foreground transition-colors hover:bg-white/15 focus:outline-none focus-visible:ring-2 focus-visible:ring-white/60"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>
    </div>
  )
}
