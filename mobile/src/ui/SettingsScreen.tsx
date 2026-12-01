import { useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Image } from 'expo-image';
import { useUi } from './UiProvider';

export function SettingsScreen({ onBack }: { onBack: () => void }) {
  const { colors: c, t, appearance, language, setAppearance, setLanguage, persistenceError } = useUi();
  const [dialog, setDialog] = useState<'appearance' | 'language' | null>(null);
  const appearances = [
    { id: 'dark' as const, label: t('Giao diện tối', 'Dark mode') },
    { id: 'light' as const, label: t('Giao diện sáng', 'Light mode') },
    { id: 'system' as const, label: t('Theo thiết bị', 'Use device theme') },
  ];
  const languages = [{ id: 'vi' as const, label: 'Tiếng Việt' }, { id: 'en' as const, label: 'English' }];
  const choices = dialog === 'appearance' ? appearances : languages;
  const text = { color: c.text };
  return <View style={{ flex: 1, backgroundColor: c.root }}>
    <View style={[styles.toolbar, { borderColor: c.border }]}>
      <Pressable accessibilityRole="button" accessibilityLabel={t('Quay lại', 'Back')} onPress={onBack} style={styles.icon}>
        <Image source={require('../../assets/ui/back.svg')} tintColor={c.text} style={{ width: 24, height: 24 }} />
      </Pressable>
      <Text style={[styles.caption, { color: c.muted }]}>{t('CÀI ĐẶT', 'SETTINGS')}</Text>
    </View>
    <ScrollView contentContainerStyle={styles.page}>
      <Text accessibilityRole="header" style={[styles.title, text]}>{t('Cài đặt ứng dụng', 'App Settings')}</Text>
      {(['appearance', 'language'] as const).map(key => <Pressable key={key} accessibilityRole="button" onPress={() => setDialog(key)}
        android_ripple={{ color: c.border }} style={[styles.row, { backgroundColor: c.surface, borderColor: c.cardBorder }]}>
        <Text accessible={false} style={[styles.symbol, text]}>{key === 'appearance' ? '◐' : '◎'}</Text>
        <View style={{ flex: 1, gap: 5 }}>
          <Text style={[styles.label, text]}>{key === 'appearance' ? t('Giao diện', 'Appearance') : t('Ngôn ngữ', 'Language')}</Text>
          <Text style={{ color: c.muted }}>{key === 'appearance' ? appearances.find(item => item.id === appearance)?.label : languages.find(item => item.id === language)?.label}</Text>
        </View><Text accessible={false} style={[styles.symbol, { color: c.muted }]}>›</Text>
      </Pressable>)}
      <View style={[styles.notice, { backgroundColor: c.surface, borderColor: c.cardBorder }]}>
        <Text style={[styles.label, text]}>{t('Lưu ý mục đích giáo dục & phi thương mại', 'Educational & non-commercial notice')}</Text>
        <Text style={{ color: c.body, lineHeight: 23 }}>{t(
          'Limo Play là dự án học tập tại trường đại học. Nội dung từ VnExpress, YouTube và Spotify thuộc về chủ sở hữu tương ứng. Ứng dụng hiển thị nguồn và sử dụng các liên kết hoặc trình phát được hỗ trợ; mục đích giáo dục không tự động cấp quyền sử dụng nội dung.',
          'Limo Play is a university learning project. VnExpress, YouTube and Spotify content belongs to its respective owners. The app attributes sources and uses supported links or players; educational use does not automatically grant content rights.')}</Text>
      </View>
      {persistenceError && <Text accessibilityLiveRegion="polite" style={{ color: c.muted }}>{t('Chưa lưu được tùy chọn trên thiết bị. Thay đổi vẫn có hiệu lực trong phiên này.', 'Could not save preferences on this device. Changes still apply in this session.')}</Text>}
    </ScrollView>
    <Modal visible={dialog !== null} transparent animationType="fade" onRequestClose={() => setDialog(null)}>
      <View style={[styles.overlay, { backgroundColor: c.overlay }]}>
        <View accessibilityViewIsModal style={[styles.dialog, { backgroundColor: c.surface, borderColor: c.border }]}>
          <Text accessibilityRole="header" style={[styles.label, text]}>{dialog === 'appearance' ? t('Chọn giao diện', 'Choose appearance') : t('Chọn ngôn ngữ', 'Choose language')}</Text>
          {choices.map(choice => <Pressable key={choice.id} accessibilityRole="radio"
            accessibilityState={{ checked: choice.id === (dialog === 'appearance' ? appearance : language) }}
            onPress={() => { if (dialog === 'appearance') setAppearance(choice.id as typeof appearance); else setLanguage(choice.id as typeof language); }}
            style={styles.choice}>
            <Text style={[{ flex: 1 }, text]}>{choice.label}</Text>
            <Text accessible={false} style={{ color: c.accentIcon, fontSize: 22 }}>{choice.id === (dialog === 'appearance' ? appearance : language) ? '◉' : '○'}</Text>
          </Pressable>)}
          <Pressable accessibilityRole="button" onPress={() => setDialog(null)} style={[styles.close, { backgroundColor: c.elevated }]}>
            <Text style={[styles.label, text]}>{t('Đóng', 'Close')}</Text>
          </Pressable>
        </View>
      </View>
    </Modal>
  </View>;
}
const styles = StyleSheet.create({
  toolbar: { minHeight: 54, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 12, borderBottomWidth: StyleSheet.hairlineWidth },
  icon: { minHeight: 48, minWidth: 48, justifyContent: 'center', alignItems: 'center' },
  caption: { fontSize: 12, fontWeight: '800', letterSpacing: 1 },
  page: { width: '100%', maxWidth: 720, alignSelf: 'center', padding: 16, gap: 14, paddingBottom: 32 },
  title: { fontSize: 24, fontWeight: '800', marginBottom: 6 },
  row: { minHeight: 80, flexDirection: 'row', alignItems: 'center', padding: 14, gap: 14, borderRadius: 14, borderWidth: 1, overflow: 'hidden' },
  symbol: { fontSize: 25 }, label: { fontSize: 16, fontWeight: '700' },
  notice: { padding: 16, gap: 12, borderRadius: 14, borderWidth: 1, marginTop: 8 },
  overlay: { flex: 1, justifyContent: 'center', padding: 24 },
  dialog: { width: '100%', maxWidth: 440, alignSelf: 'center', padding: 20, borderRadius: 20, borderWidth: 1, gap: 10 },
  choice: { minHeight: 52, flexDirection: 'row', alignItems: 'center', gap: 12 },
  close: { minHeight: 48, alignItems: 'center', justifyContent: 'center', borderRadius: 12, marginTop: 8 },
});
