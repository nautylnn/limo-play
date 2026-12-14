import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { AuthCard } from './AuthCard';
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
  const [expanded, setExpanded] = useState<'preferences' | 'favorites' | null>(null);
  if (!account) return null;

  const profile = account.profile;
  const groups = [
    { id: 'news', label: t('Tin tức', 'News'), choices: NEWS_CATEGORIES },
    { id: 'music', label: t('Nhạc', 'Music'), choices: catalog.musicCategories },
    { id: 'video', label: 'Video', choices: catalog.videoCategories },
  ] as const;

  if (!profile && account.origin) {
    return <AuthCard key={account.origin} account={account} origin={account.origin} />;
  }

  return (
    <View style={styles.panel}>
      <Text accessibilityRole="header" style={styles.title}>{t('Tài khoản', 'Account')}</Text>
      <Text style={styles.text}>{profile ? profile.username + ' · ' + (profile.role === 'admin' ? 'Admin' : 'User') : t('Khách', 'Guest')}</Text>
      {account.error ? <Text accessibilityLiveRegion="polite" style={styles.text}>{account.error}</Text> : null}
      {!profile ? (
        <Text style={styles.text}>{t('Kết nối backend trong mục Máy chủ Docker để dùng tài khoản.',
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
});
