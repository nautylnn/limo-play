import { useState } from 'react';
import type { ReactNode } from 'react';
import {
  ActivityIndicator,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Image } from 'expo-image';
import { testServerConnection } from '../api';
import { normalizeServerUrl } from './preferences';
import { useUi } from './UiProvider';

const DEFAULT_DOCKER_SERVER = '192.168.1.25:8000';

export function SettingsScreen({ onBack, accountPanel }: { onBack: () => void; accountPanel?: ReactNode }) {
  const {
    colors: c,
    t,
    appearance,
    language,
    openMode,
    serverUrl,
    setAppearance,
    setLanguage,
    setOpenMode,
    setServerUrl,
    persistenceError,
  } = useUi();

  const [dialog, setDialog] = useState<'appearance' | 'language' | 'openMode' | 'server' | null>(null);
  const [serverDraft, setServerDraft] = useState(serverUrl);
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<{ ok: boolean; message: string } | null>(null);

  const appearances = [
    { id: 'dark' as const, label: t('Giao diện tối', 'Dark theme') },
    { id: 'light' as const, label: t('Giao diện sáng', 'Light theme') },
    { id: 'system' as const, label: t('Theo thiết bị', 'Use device theme') },
  ];
  const languages = [
    { id: 'vi' as const, label: 'Tiếng Việt' },
    { id: 'en' as const, label: 'English' },
  ];
  const openModes = [
    { id: 'in_app' as const, label: t('Trình duyệt trong app (mặc định)', 'In-app browser (default)') },
    { id: 'external' as const, label: t('Ứng dụng trên điện thoại', 'Phone apps / external browser') },
  ];

  const choiceList =
    dialog === 'appearance' ? appearances : dialog === 'language' ? languages : openModes;
  const activeChoice =
    dialog === 'appearance' ? appearance : dialog === 'language' ? language : openMode;

  function openServerDialog() {
    setServerDraft(serverUrl);
    setTestResult(null);
    setDialog('server');
  }

  async function handleTestConnection() {
    const target = serverDraft.trim() || DEFAULT_DOCKER_SERVER;
    if (!serverDraft.trim()) {
      setServerDraft(target);
    }
    setTesting(true);
    setTestResult(null);
    const result = await testServerConnection(target);
    setTesting(false);
    if (result.ok) {
      setTestResult({
        ok: true,
        message: t(`Kết nối thành công tới ${result.service} (${result.url})`, `Connected to ${result.service} (${result.url})`),
      });
    } else {
      setTestResult({
        ok: false,
        message: t(`Không kết nối được: ${result.error}`, `Connection failed: ${result.error}`),
      });
    }
  }

  function handleSaveServer() {
    const target = serverDraft.trim() || DEFAULT_DOCKER_SERVER;
    const normalized = normalizeServerUrl(target);
    if (!normalized) {
      setTestResult({
        ok: false,
        message: t('Địa chỉ không hợp lệ. Ví dụ: 192.168.1.25:8000', 'Invalid address. Example: 192.168.1.25:8000'),
      });
      return;
    }
    setServerDraft(target);
    setServerUrl(normalized);
    setDialog(null);
  }

  const text = { color: c.text };

  return (
    <View style={{ flex: 1, backgroundColor: c.root }}>
      <View style={styles.subHeader}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('Quay lại', 'Back')}
          onPress={onBack}
          style={styles.iconBtn}
        >
          <Image
            source={require('../../assets/ui/back.svg')}
            tintColor={c.accentIcon}
            style={{ width: 22, height: 22 }}
          />
        </Pressable>
        <Text style={[styles.caption, { color: c.accentIcon }]}>{t('CÀI ĐẶT', 'SETTINGS')}</Text>
      </View>

      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.page}>
        <Text accessibilityRole="header" style={[styles.title, text]}>
          {t('Cài đặt ứng dụng', 'App Settings')}
        </Text>

        {accountPanel}
        <View style={[styles.group, { backgroundColor: c.surface, borderColor: c.cardBorder }]}>
          <Pressable
            accessibilityRole="button"
            onPress={() => setDialog('appearance')}
            android_ripple={{ color: c.border, borderless: false }}
            style={[styles.row, { borderBottomColor: c.border }]}
          >
            <View style={[styles.rowIcon, { backgroundColor: c.elevated }]}>
              <Text style={{ color: c.accentIcon, fontSize: 17 }}>◐</Text>
            </View>
            <View style={styles.rowCopy}>
              <Text style={[styles.label, text]}>{t('Giao diện', 'Appearance')}</Text>
              <Text style={[styles.rowValue, { color: c.muted }]}>
                {appearances.find((item) => item.id === appearance)?.label}
              </Text>
            </View>
            <Text accessible={false} style={[styles.chevron, { color: c.muted }]}>›</Text>
          </Pressable>

          <Pressable
            accessibilityRole="button"
            onPress={() => setDialog('language')}
            android_ripple={{ color: c.border, borderless: false }}
            style={[styles.row, { borderBottomColor: c.border }]}
          >
            <View style={[styles.rowIcon, { backgroundColor: c.elevated }]}>
              <Text style={{ fontSize: 16 }}>🌐</Text>
            </View>
            <View style={styles.rowCopy}>
              <Text style={[styles.label, text]}>{t('Ngôn ngữ', 'Language')}</Text>
              <Text style={[styles.rowValue, { color: c.muted }]}>
                {languages.find((item) => item.id === language)?.label}
              </Text>
            </View>
            <Text accessible={false} style={[styles.chevron, { color: c.muted }]}>›</Text>
          </Pressable>

          <Pressable
            accessibilityRole="button"
            onPress={() => setDialog('openMode')}
            android_ripple={{ color: c.border, borderless: false }}
            style={[styles.row, { borderBottomColor: c.border }]}
          >
            <View style={[styles.rowIcon, { backgroundColor: c.elevated }]}>
              <Text style={{ fontSize: 16 }}>🧭</Text>
            </View>
            <View style={styles.rowCopy}>
              <Text style={[styles.label, text]}>{t('Cách mở Báo / YouTube / YT Music', 'How services open')}</Text>
              <Text style={[styles.rowValue, { color: c.muted }]}>
                {openModes.find((item) => item.id === openMode)?.label}
              </Text>
            </View>
            <Text accessible={false} style={[styles.chevron, { color: c.muted }]}>›</Text>
          </Pressable>

          <Pressable
            accessibilityRole="button"
            onPress={openServerDialog}
            android_ripple={{ color: c.border, borderless: false }}
            style={[styles.row, { borderBottomWidth: 0 }]}
          >
            <View style={[styles.rowIcon, { backgroundColor: c.elevated }]}>
              <Text style={{ fontSize: 16 }}>🖥</Text>
            </View>
            <View style={styles.rowCopy}>
              <Text style={[styles.label, text]}>{t('Máy chủ Docker', 'Docker Server')}</Text>
              <Text style={[styles.rowValue, { color: c.muted }]} numberOfLines={1}>
                {serverUrl || t('Chế độ độc lập trên điện thoại', 'Standalone on-device mode')}
              </Text>
            </View>
            <Text accessible={false} style={[styles.chevron, { color: c.muted }]}>›</Text>
          </Pressable>
        </View>

        <View
          style={[
            styles.notice,
            {
              backgroundColor: c.surface,
              borderColor: c.cardBorder,
              borderLeftColor: c.accent,
            },
          ]}
        >
          <View style={styles.noticeHeader}>
            <Text style={{ fontSize: 15 }}>🎓</Text>
            <Text style={[styles.noticeTitle, text]}>
              {t('Lưu ý mục đích giáo dục & phi thương mại', 'Educational & non-commercial notice')}
            </Text>
          </View>
          <Text style={{ color: c.muted, fontSize: 13, lineHeight: 20 }}>
            {t(
              'Ứng dụng Limo Play được phát triển hoàn toàn phục vụ mục đích học tập và nghiên cứu tại trường đại học. Chúng tôi tuyệt đối không thương mại hóa ứng dụng này vì dữ liệu bài báo, video và âm nhạc được tổng hợp thử nghiệm từ các nền tảng đối tác (VnExpress, Thanh Niên, Tuổi Trẻ, YouTube, YouTube Music).',
              'Limo Play is developed strictly for university educational and academic research purposes. We will not commercialize this application, as news articles, video streams, and music metadata are aggregated from external providers (VnExpress, Thanh Nien, Tuoi Tre, YouTube, YouTube Music) for demonstration.',
            )}
          </Text>
        </View>

        {persistenceError && (
          <Text accessibilityLiveRegion="polite" style={{ color: c.muted, fontSize: 13 }}>
            {t(
              'Chưa lưu được tùy chọn trên thiết bị. Thay đổi vẫn có hiệu lực trong phiên này.',
              'Could not save preferences on this device. Changes still apply in this session.',
            )}
          </Text>
        )}
      </ScrollView>

      <Modal
        visible={dialog === 'appearance' || dialog === 'language' || dialog === 'openMode'}
        transparent
        animationType="fade"
        onRequestClose={() => setDialog(null)}
      >
        <View style={[styles.overlay, { backgroundColor: c.overlay }]}>
          <View
            accessibilityViewIsModal
            style={[styles.dialog, { backgroundColor: c.surface, borderColor: c.border }]}
          >
            <Text accessibilityRole="header" style={[styles.modalTitle, text]}>
              {dialog === 'appearance'
                ? t('Chọn giao diện', 'Choose appearance')
                : dialog === 'language'
                  ? t('Chọn ngôn ngữ', 'Choose language')
                  : t('Cách mở dịch vụ', 'Choose open mode')}
            </Text>
            {choiceList.map((choice) => {
              const selected = choice.id === activeChoice;
              return (
                <Pressable
                  key={choice.id}
                  accessibilityRole="radio"
                  accessibilityState={{ checked: selected }}
                  onPress={() => {
                    if (dialog === 'appearance') setAppearance(choice.id as typeof appearance);
                    else if (dialog === 'language') setLanguage(choice.id as typeof language);
                    else setOpenMode(choice.id as typeof openMode);
                  }}
                  style={[
                    styles.choice,
                    {
                      backgroundColor: c.elevated,
                      borderColor: selected ? c.accentIcon : c.cardBorder,
                    },
                  ]}
                >
                  <Text style={[{ flex: 1, fontSize: 14, fontWeight: '700' }, text]}>{choice.label}</Text>
                  <View style={[styles.radioCircle, { borderColor: selected ? c.accentIcon : c.muted }]}>
                    {selected && <View style={[styles.radioDot, { backgroundColor: c.accentIcon }]} />}
                  </View>
                </Pressable>
              );
            })}
            <Pressable
              accessibilityRole="button"
              onPress={() => setDialog(null)}
              style={[styles.close, { backgroundColor: c.accent }]}
            >
              <Text style={{ color: c.accentText, fontSize: 14, fontWeight: '800' }}>{t('Đóng', 'Close')}</Text>
            </Pressable>
          </View>
        </View>
      </Modal>

      <Modal
        visible={dialog === 'server'}
        transparent
        animationType="fade"
        onRequestClose={() => setDialog(null)}
      >
        <View style={[styles.overlay, { backgroundColor: c.overlay }]}>
          <View
            accessibilityViewIsModal
            style={[styles.dialog, { backgroundColor: c.surface, borderColor: c.border }]}
          >
            <Text accessibilityRole="header" style={[styles.modalTitle, text]}>
              {t('Địa chỉ máy chủ Docker', 'Docker Server Address')}
            </Text>
            <Text style={{ color: c.muted, fontSize: 12.5, lineHeight: 18 }}>
              {t(
                'Nhập IP Wi-Fi của máy đang chạy Docker (mặc định 192.168.1.25:8000). Nếu để trống, nút Kiểm tra / Lưu & Kết nối sẽ dùng địa chỉ mặc định này.',
                'Enter the Wi-Fi IP of the PC running Docker (default 192.168.1.25:8000). If left blank, Test / Save & Connect will use this default address.',
              )}
            </Text>
            <TextInput
              accessibilityLabel={t('Địa chỉ máy chủ Docker', 'Docker server address')}
              value={serverDraft}
              onChangeText={setServerDraft}
              placeholder="192.168.1.25:8000"
              placeholderTextColor={c.muted}
              autoCapitalize="none"
              autoCorrect={false}
              keyboardType="url"
              style={[
                styles.input,
                {
                  backgroundColor: c.elevated,
                  borderColor: c.inputBorder,
                  color: c.text,
                },
              ]}
            />
            {testing && (
              <View style={styles.testRow}>
                <ActivityIndicator size="small" color={c.accentIcon} />
                <Text style={{ color: c.muted, fontSize: 12.5 }}>{t('Đang kiểm tra…', 'Testing connection…')}</Text>
              </View>
            )}
            {testResult && (
              <Text style={{ color: testResult.ok ? c.accentIcon : '#f87171', fontSize: 12.5, fontWeight: '700' }}>
                {testResult.message}
              </Text>
            )}
            <View style={styles.serverButtons}>
              <Pressable
                accessibilityRole="button"
                onPress={handleTestConnection}
                style={[styles.secondaryBtn, { backgroundColor: c.elevated, borderColor: c.border }]}
              >
                <Text style={[styles.secondaryText, text]}>{t('Kiểm tra', 'Test')}</Text>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                onPress={handleSaveServer}
                style={[styles.saveBtn, { backgroundColor: c.accent }]}
              >
                <Text style={{ color: c.accentText, fontSize: 13.5, fontWeight: '800' }}>
                  {t('Lưu & Kết nối', 'Save & Connect')}
                </Text>
              </Pressable>
            </View>
            <View style={styles.serverFooter}>
              <Pressable
                accessibilityRole="button"
                onPress={() => {
                  setServerUrl('');
                  setDialog(null);
                }}
                style={styles.textLink}
              >
                <Text style={{ color: c.accentIcon, fontSize: 13, fontWeight: '700' }}>
                  {t('Dùng chế độ độc lập', 'Use standalone mode')}
                </Text>
              </Pressable>
              <Pressable accessibilityRole="button" onPress={() => setDialog(null)} style={styles.textLink}>
                <Text style={{ color: c.muted, fontSize: 13, fontWeight: '700' }}>{t('Đóng', 'Close')}</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  subHeader: {
    minHeight: 50,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
  },
  iconBtn: { minHeight: 44, minWidth: 44, justifyContent: 'center', alignItems: 'flex-start' },
  caption: { fontSize: 11, fontWeight: '800', letterSpacing: 0.7 },
  page: { width: '100%', maxWidth: 720, alignSelf: 'center', padding: 16, gap: 16, paddingBottom: 32 },
  title: { fontSize: 22, fontWeight: '800' },
  group: { borderRadius: 14, borderWidth: 1, overflow: 'hidden' },
  row: {
    minHeight: 66,
    flexDirection: 'row',
    alignItems: 'center',
    padding: 14,
    gap: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  rowIcon: { width: 36, height: 36, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  rowCopy: { flex: 1, minWidth: 0, gap: 2 },
  label: { fontSize: 15, fontWeight: '700' },
  rowValue: { fontSize: 13 },
  chevron: { fontSize: 20, paddingLeft: 4 },
  notice: { padding: 14, gap: 8, borderRadius: 14, borderWidth: 1, borderLeftWidth: 4 },
  noticeHeader: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  noticeTitle: { fontSize: 14, fontWeight: '800', flex: 1 },
  overlay: { flex: 1, justifyContent: 'center', padding: 20 },
  dialog: {
    width: '100%',
    maxWidth: 380,
    alignSelf: 'center',
    padding: 18,
    borderRadius: 18,
    borderWidth: 1,
    gap: 12,
  },
  modalTitle: { fontSize: 17, fontWeight: '800' },
  choice: {
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 14,
    paddingVertical: 11,
    borderRadius: 12,
    borderWidth: 1,
    gap: 12,
  },
  radioCircle: { width: 18, height: 18, borderRadius: 9, borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
  radioDot: { width: 10, height: 10, borderRadius: 5 },
  close: {
    alignSelf: 'flex-end',
    minHeight: 40,
    paddingHorizontal: 16,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 4,
  },
  input: {
    minHeight: 44,
    borderRadius: 10,
    borderWidth: 1,
    paddingHorizontal: 12,
    fontSize: 14,
  },
  testRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  serverButtons: { flexDirection: 'row', gap: 8 },
  secondaryBtn: {
    minHeight: 42,
    paddingHorizontal: 14,
    borderRadius: 10,
    borderWidth: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  secondaryText: { fontSize: 13.5, fontWeight: '700' },
  saveBtn: {
    flex: 1,
    minHeight: 42,
    paddingHorizontal: 14,
    borderRadius: 10,
    justifyContent: 'center',
    alignItems: 'center',
  },
  serverFooter: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingTop: 2 },
  textLink: { minHeight: 36, justifyContent: 'center' },
});
