import type { CapacitorConfig } from '@capacitor/cli';
// Set KRCS_ADMIN_URL at build time to the deployed HTTPS administration URL.
const config: CapacitorConfig = {
  appId: 'pg.marketplace.krcsadmin',
  appName: 'KRCS Administration',
  webDir: 'administration/public',
  server: { url: process.env.KRCS_ADMIN_URL || 'https://REPLACE-WITH-YOUR-ADMIN-HTTPS-URL', cleartext: false },
  android: { allowMixedContent: false },
  ios: { contentInset: 'automatic' }
};
export default config;
