import { useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { MediaTile } from '../content/MediaTile';
import type { MediaCard } from '../types';
import { useAccount } from './AccountProvider';
import { ALL_CATEGORY, defaultCategory, NEWS_CATEGORIES } from './catalogOptions';
import type { CatalogOptions } from './catalogOptions';
import { usePaletteStyles, useUi } from './UiProvider';

export function AccountPanel({ catalog, onOpen }: { catalog: CatalogOptions; onOpen: (item: MediaCard) => Promise<void> }) {
  const account = useAccount();
  const styles = usePaletteStyles(baseStyles);
  const { t, language, colors } = useUi();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [creating, setCreating] = useState(false);
  const [expanded, setExpanded] = useState<'signin' | 'preferences' | 'favorites' | null>(null);
  if (!account) return null;

  const profile = account.profile;
  const canSubmit = !account.busy && /^[a-z0-9_]{3,32}$/i.test(username.trim()) && password.length >= 8;
  const groups = [
    { id: 'news', label: t('Tin tức', 'News'), choices: NEWS_CATEGORIES },
    { id: 'music', label: t('Nhạc', 'Music'), choices: catalog.musicCategories },
    { id: 'video', label: 'Video', choices: catalog.videoCategories },
  ] as const;

  function submit() {
    if (!account || !canSubmit) return;
    void account.signIn(username.trim(), password, creating);
    setPassword('');
  }

  return (
    <View style={styles.panel}>
      <Text accessibilityRole="header" style={styles.title}>{t('Tài khoản', 'Account')}</Text>
      <Text style={styles.text}>{profile ? profile.username + ' · ' + (profile.role === 'admin' ? 'Admin' : 'User') : t('Khách', 'Guest')}</Text>
      {account.error ? <Text accessibilityLiveRegion="polite" style={styles.text}>{account.error}</Text> : null}
      {!profile ? (
        account.origin ? (
          <>
            <Pressable accessibilityRole="button" style={styles.button} onPress={() => setExpanded(expanded === 'signin' ? null : 'signin')}>
              <Text style={styles.action}>{t('Đăng nhập hoặc tạo tài khoản', 'Sign in or create an account')}</Text>
            </Pressable>
            {expanded === 'signin' && (
              <View style={styles.fields}>
                <Text style={styles.text}>{account.origin}</Text>
                {account.origin.startsWith('http:') && (
                  <Text style={styles.text}>
                    {t('Máy chủ HTTP chỉ dùng cho demo trong mạng riêng. Hãy dùng mật khẩu dành riêng cho demo.',
                      'Use HTTP only on a private demo network, with a password created for this demo.')}
                  </Text>
                )}
                <TextInput value={username} onChangeText={setUsername} autoCapitalize="none" autoCorrect={false}
                  maxLength={32} accessibilityLabel={t('Tên tài khoản', 'Username')} placeholder={t('Tên tài khoản', 'Username')}
                  placeholderTextColor={colors.muted} style={styles.input} />
                <TextInput value={password} onChangeText={setPassword} autoCapitalize="none" secureTextEntry
                  maxLength={128} accessibilityLabel={t('Mật khẩu', 'Password')} placeholder={t('Mật khẩu (ít nhất 8 ký tự)', 'Password (at least 8 characters)')}
                  placeholderTextColor={colors.muted} style={styles.input} onSubmitEditing={submit} />
                <Pressable accessibilityRole="button" accessibilityState={{ disabled: !canSubmit }} disabled={!canSubmit}
                  style={[styles.button, !canSubmit && styles.disabled]} onPress={submit}>
                  <Text style={styles.action}>{creating ? t('Tạo tài khoản', 'Create account') : t('Đăng nhập', 'Sign in')}</Text>
                </Pressable>
                <Pressable accessibilityRole="button" style={styles.button} disabled={account.busy}
                  onPress={() => { setCreating(!creating); setPassword(''); }}>
                  <Text style={styles.text}>{creating ? t('Đã có tài khoản?', 'Already have an account?') : t('Tạo tài khoản mới', 'Create a new account')}</Text>
                </Pressable>
              </View>
            )}
          </>
        ) : <Text style={styles.text}>{t('Kết nối backend trong mục Máy chủ Docker để dùng tài khoản.',
          'Connect a backend in Docker Server settings to use an account.')}</Text>
      ) : (
        <>
          <Pressable accessibilityRole="button" accessibilityState={{ expanded: expanded === 'preferences' }}
            style={styles.button} onPress={() => setExpanded(expanded === 'preferences' ? null : 'preferences')}>
            <Text style={styles.action}>{t('Tùy chọn nội dung', 'Content preferences')}</Text>
          </Pressable>
          {expanded === 'preferences' && groups.map(group => (
            <View key={group.id} style={styles.fields}>
              <Text accessibilityRole="header" style={styles.title}>{group.label}</Text>
              <View style={styles.choices}>
                {[ALL_CATEGORY, ...group.choices].map(choice => {
                  const current = defaultCategory(group.choices, profile.preferences[group.id]);
                  const selected = current === choice.id;
                  return (
                    <Pressable key={choice.id} accessibilityRole="button" accessibilityState={{ selected }}
                      disabled={account.busy} onPress={() => { void account.savePreference(group.id, choice.id); }}
                      style={[styles.button, selected && { borderColor: colors.accentIcon }]}>
                      <Text style={selected ? styles.action : styles.text}>{language === 'vi' ? choice.labelVi : choice.labelEn}</Text>
                    </Pressable>
                  );
                })}
              </View>
            </View>
          ))}
          <Pressable accessibilityRole="button" accessibilityState={{ expanded: expanded === 'favorites' }}
            style={styles.button} onPress={() => setExpanded(expanded === 'favorites' ? null : 'favorites')}>
            <Text style={styles.action}>{t('Yêu thích', 'Favorites')} ({profile.favorites.length})</Text>
          </Pressable>
          {expanded === 'favorites' && (
            profile.favorites.length > 0
              ? profile.favorites.map(item => <MediaTile key={item.mediaType + ':' + item.id} item={item} onOpen={onOpen} />)
              : <Text style={styles.text}>{t('Bấm hình trái tim trên thẻ nội dung để lưu vào đây.', 'Tap a heart on a content card to save it here.')}</Text>
          )}
          <Pressable accessibilityRole="button" style={styles.button} disabled={account.busy} onPress={() => { account.signOut(); setExpanded(null); }}>
            <Text style={styles.text}>{t('Đăng xuất', 'Sign out')}</Text>
          </Pressable>
        </>
      )}
    </View>
  );
}

const baseStyles = StyleSheet.create({
  panel: { backgroundColor: '#121c28', borderColor: '#2b3b49', borderWidth: 1, borderRadius: 14, padding: 14, gap: 10 },
  fields: { gap: 8 },
  choices: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  title: { color: '#f1f5f9', fontWeight: '800', fontSize: 16 },
  text: { color: '#b7c7d6', fontSize: 14, lineHeight: 20 },
  action: { color: '#c6f36c', fontWeight: '700' },
  button: { minHeight: 44, justifyContent: 'center', alignSelf: 'flex-start', maxWidth: '100%', paddingHorizontal: 12, paddingVertical: 7, borderRadius: 10, borderWidth: 1, borderColor: '#293848' },
  input: { minHeight: 44, borderRadius: 10, color: '#f1f5f9', borderWidth: 1, borderColor: '#526778', paddingHorizontal: 12 },
  disabled: { opacity: 0.5 },
});
