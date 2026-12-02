const {
  AndroidConfig,
  withAndroidColors,
  withAndroidManifest,
  withAndroidStyles,
} = require('expo/config-plugins');

module.exports = function withAndroidQueries(config) {
  config = withAndroidColors(config, (configWithColors) => {
    configWithColors.modResults = AndroidConfig.Colors.assignColorValue(configWithColors.modResults, {
      name: 'splashscreen_background',
      value: '#18191a',
    });
    configWithColors.modResults = AndroidConfig.Colors.assignColorValue(configWithColors.modResults, {
      name: 'iconBackground',
      value: '#18191a',
    });
    return configWithColors;
  });

  config = withAndroidStyles(config, (configWithStyles) => {
    configWithStyles.modResults = AndroidConfig.Styles.assignStylesValue(configWithStyles.modResults, {
      add: true,
      parent: AndroidConfig.Styles.getAppThemeGroup(),
      name: 'android:windowBackground',
      value: '@color/splashscreen_background',
    });
    return configWithStyles;
  });

  return withAndroidManifest(config, (configWithManifest) => {
    const { manifest } = configWithManifest.modResults;
    // Allow HTTP LAN connections to lecturer/teammate Docker servers configured at runtime.
    if (manifest.application?.[0]) {
      manifest.application[0].$['android:usesCleartextTraffic'] = 'true';
    }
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
