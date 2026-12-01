const { withAndroidManifest } = require('expo/config-plugins');

module.exports = function withAndroidQueries(config) {
  return withAndroidManifest(config, (configWithManifest) => {
    const { manifest } = configWithManifest.modResults;
    // LAN-only classroom builds need HTTP video and ws://. Rebuild after changing
    // this URL. HTTPS builds do not enable cleartext traffic.
    try {
      const endpoint = new URL(process.env.EXPO_PUBLIC_API_URL || 'http://10.0.2.2:8000');
      const lan = /^(localhost|127\.0\.0\.1|10\.|192\.168\.|172\.(1[6-9]|2[0-9]|3[01])\.)/.test(endpoint.hostname);
      if (endpoint.protocol === 'http:' && lan && manifest.application?.[0]) {
        manifest.application[0].$['android:usesCleartextTraffic'] = 'true';
      }
    } catch { /* Invalid URLs are reported by the app request layer. */ }
    manifest.queries = manifest.queries ?? [];
    manifest.queries.push(
      {
        intent: [{
          action: [{ $: { 'android:name': 'android.intent.action.VIEW' } }],
          category: [{ $: { 'android:name': 'android.intent.category.BROWSABLE' } }],
          data: [{ $: { 'android:scheme': 'spotify' } }],
        }],
      },
      {
        intent: [{
          action: [{ $: { 'android:name': 'android.intent.action.VIEW' } }],
          category: [{ $: { 'android:name': 'android.intent.category.BROWSABLE' } }],
          data: [{ $: { 'android:scheme': 'vnd.youtube' } }],
        }],
      },
    );
    return configWithManifest;
  });
};
