// The name people read for a system code. The code itself stays `VMMS` everywhere else.
export function systemLabel(code: string): string {
  return code === 'VMMS' ? 'VMMMS' : code;
}
