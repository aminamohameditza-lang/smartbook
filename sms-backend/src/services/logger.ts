export function maskPhone(phone: string): string {
  if (!phone || phone.length < 7) return '***';
  const start = phone.slice(0, 6);
  const end = phone.slice(-3);
  return `${start}***${end}`;
}

export function maskApiKey(key: string): string {
  if (!key || key.length < 8) return '****';
  return `${key.slice(0, 4)}...${key.slice(-4)}`;
}

export const logger = {
  info: (msg: string, meta?: any) => {
    const timestamp = new Date().toISOString();
    console.log(`[${timestamp}] [INFO] ${msg}`, meta ? JSON.stringify(meta) : '');
  },
  warn: (msg: string, meta?: any) => {
    const timestamp = new Date().toISOString();
    console.warn(`[${timestamp}] [WARN] ${msg}`, meta ? JSON.stringify(meta) : '');
  },
  error: (msg: string, error?: any) => {
    const timestamp = new Date().toISOString();
    const errMsg = error instanceof Error ? error.message : error ? JSON.stringify(error) : '';
    console.error(`[${timestamp}] [ERROR] ${msg} ${errMsg}`);
  }
};
