export const REASONS: Record<string, string> = {
  branch_not_assigned: 'no estaba asignado a esta sucursal',
  no_location: 'no se pudo obtener su ubicación',
  accuracy_unavailable: 'el teléfono no reportó la precisión del GPS',
  low_accuracy: 'la precisión del GPS era baja',
  outside_radius: 'parece que no estaba dentro del local',
  unexpected_sequence: 'el movimiento no corresponde con el registro anterior (por ejemplo, dos entradas seguidas)',
  shared_device: 'el dispositivo se usó con otra persona ese día',
}

export const STATUS_LABEL: Record<string, string> = {
  valid: 'Válido', pending_review: 'En revisión', voided: 'Rechazado', superseded: 'Reemplazado por un reintento',
}

export const fmtTime = (iso: string) =>
  new Date(iso).toLocaleString('es-MX', { timeZone: 'America/Mexico_City', dateStyle: 'short', timeStyle: 'short' })
