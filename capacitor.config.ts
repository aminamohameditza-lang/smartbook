import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'co.tz.milepos.app',
  appName: 'MileMarketSystem POS',
  webDir: 'dist',
  server: {
    androidScheme: 'https'
  }
};

export default config;
