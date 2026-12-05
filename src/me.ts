import { useCallback, useEffect, useState } from 'react'
import { supabase } from './supabase'

export type Me = {
  id: string; business_id: string; full_name: string; role: 'OWNER' | 'MANAGER' | 'EMPLOYEE'
  business_name: string
}

const KEY = 'jovi_business'
const readSaved = () => { try { return localStorage.getItem(KEY) } catch { return null } }
const save = (v: string) => { try { localStorage.setItem(KEY, v) } catch { /* sin almacenamiento: se usa la primera empresa */ } }

// Fichas de empleado de la cuenta (una por empresa). `me` es la empresa elegida (o la primera).
export function useMe(userId: string | undefined) {
  const [all, setAll] = useState<Me[]>([])
  const [sel, setSel] = useState<string | null>(readSaved())
  const [done, setDone] = useState(false)

  const reload = useCallback(async () => {
    if (!userId) return
    const { data } = await supabase.from('employees')
      .select('id,business_id,full_name,role,businesses(name)').eq('user_id', userId).order('created_at')
    setAll((data ?? []).map((r) => {
      const b = r.businesses as unknown as { name: string } | { name: string }[] | null
      return {
        id: r.id, business_id: r.business_id, full_name: r.full_name, role: r.role,
        business_name: (Array.isArray(b) ? b[0]?.name : b?.name) ?? '',
      } as Me
    }))
    setDone(true)
  }, [userId])
  useEffect(() => { void reload() }, [reload])

  const me = all.find((e) => e.business_id === sel) ?? all[0] ?? null
  const choose = (businessId: string) => { save(businessId); setSel(businessId) }
  return { me, all, done, choose, reload }
}
