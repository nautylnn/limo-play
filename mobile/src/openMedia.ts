import * as Linking from 'expo-linking';
import * as WebBrowser from 'expo-web-browser';
import { Alert } from 'react-native';

import { MediaCard } from './types';

async function openFallback(webUrl: string) {
  await WebBrowser.openBrowserAsync(webUrl, {
    controlsColor: '#ddff61',
    toolbarColor: '#071218',
    showTitle: true,
  });
}

export async function openMedia(item: MediaCard): Promise<void> {
  if (!item.deepLink) {
    await openFallback(item.webUrl);
    return;
  }

  try {
    const supported = await Linking.canOpenURL(item.deepLink);
    if (supported) {
      await Linking.openURL(item.deepLink);
      return;
    }
    await openFallback(item.webUrl);
  } catch {
    try {
      await openFallback(item.webUrl);
    } catch {
      Alert.alert('Không thể mở nội dung', 'Vui lòng kiểm tra kết nối mạng và thử lại.');
    }
  }
}
