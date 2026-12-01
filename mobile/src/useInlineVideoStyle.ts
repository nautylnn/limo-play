import { useWindowDimensions } from 'react-native';

export function useInlineVideoStyle() {
  const { width, height } = useWindowDimensions();
  // Leave room for app controls in short landscape windows. Embedded
  // providers still need space for their own controls.
  const maxWidth = width > height && height < 480
    ? Math.max(360, Math.round(height * 0.65 * (16 / 9)))
    : 720;
  return { maxWidth, alignSelf: 'center' as const };
}
