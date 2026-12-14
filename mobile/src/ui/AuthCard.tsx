import { type ComponentRef, useRef, useState } from 'react';
import { ActivityIndicator, Image, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import type { useAccount } from './AccountProvider';
import { usePaletteStyles, useUi } from './UiProvider';

type Account = NonNullable<ReturnType<typeof useAccount>>;

export function AuthCard({ account, origin }: { account: Account; origin: string }) {
  const { colors, t, darkMode } = useUi();
  const s = usePaletteStyles(styles);
  const [open, setOpen] = useState(false);
  const [create, setCreate] = useState(false);
  const [name, setName] = useState('');
  const [password, setPassword] = useState('');
  const [visible, setVisible] = useState(false);
  const [focus, setFocus] = useState('');
  const [attempt, setAttempt] = useState(false);
  const userInput = useRef<ComponentRef<typeof TextInput>>(null);
  const passInput = useRef<ComponentRef<typeof TextInput>>(null);
  const login = t('Đăng nhập', 'Sign in');
  const signup = t('Đăng ký', 'Sign up');
  const validName = /^[a-z0-9_]{3,32}$/i.test(name.trim());
  const duplicate = create && account.errorStatus === 409;
  const invalidName = duplicate || (attempt && !validName);
  const short = attempt && password.length < 8;
  const errorColor = darkMode ? '#ff9e9e' : '#a52230';
  const alert = [s.hint, { color: errorColor }];
  const border = (key: string, invalid: boolean) => ({
    borderColor: invalid ? errorColor : focus === key ? colors.accentIcon : colors.inputBorder,
  });
  const message = account.errorStatus === 401
    ? t('Tên tài khoản hoặc mật khẩu chưa đúng. Hãy thử lại.', 'Incorrect username or password. Try again.')
    : account.errorStatus === 429
      ? t('Bạn đã thử nhiều lần. Vui lòng chờ rồi thử lại.', 'Too many attempts. Please wait and try again.')
      : account.errorStatus === 422 && create
        ? t('Hãy chọn tên tài khoản khác và kiểm tra mật khẩu.', 'Choose another username and check your password.')
        : account.error;

  function reset(register: boolean) {
    setCreate(register);
    setAttempt(false);
    setVisible(false);
    setPassword('');
    account.clearError();
  }

  function submit() {
    if (account.busy) return;
    setAttempt(true);
    if (!validName) return userInput.current?.focus();
    if (password.length < 8) return passInput.current?.focus();
    setVisible(false);
    void account.signIn(name.trim().toLowerCase(), password, create);
  }

  return (
    <View style={s.card}>
      <Pressable accessibilityRole="button" accessibilityState={{ expanded: open }}
        disabled={account.busy} style={s.header} onPress={() => {
          reset(false);
          setOpen(!open);
        }}>
        <Image source={require('../../assets/icon.png')} style={s.logo} accessible={false} />
        <View style={s.copy}>
          <Text style={s.brand}>LIMO PLAY</Text>
          <Text style={s.title}>{open ? (create ? t('Tạo tài khoản', 'Create account') : t('Chào bạn trở lại', 'Welcome back')) : t('Tài khoản khách', 'Guest account')}</Text>
        </View>
        <Text style={s.arrow}>{open ? '−' : '+'}</Text>
      </Pressable>
      <Text style={s.hint}>{t('Lưu nội dung yêu thích và chọn danh mục mặc định của bạn.', 'Save your favorites and choose your default categories.')}</Text>
      {!open ? (
        <>
          {!!account.error && <Text accessibilityRole="alert" style={alert}>{message}</Text>}
          <Pressable accessibilityRole="button" style={s.primary} onPress={() => { reset(false); setOpen(true); }}>
            <Text style={s.primaryText}>{t('Đăng nhập hoặc đăng ký', 'Sign in or sign up')}</Text>
          </Pressable>
        </>
      ) : (
        <>
          <View style={s.tabs}>
            {[login, signup].map((label, i) => {
              const selected = create === (i === 1);
              return <Pressable key={i} accessibilityRole="tab" accessibilityState={{ selected }}
                disabled={account.busy || selected} onPress={() => reset(i === 1)}
                style={[s.tab, selected && s.selected]}>
                <Text style={[s.tabText, selected && s.link]}>{label}</Text>
              </Pressable>;
            })}
          </View>
          <View style={s.field}>
            <Text style={s.label}>{t('Tên tài khoản', 'Username')}</Text>
            <TextInput ref={userInput} value={name} editable={!account.busy}
              onChangeText={v => { setName(v); account.clearError(); }}
              onFocus={() => setFocus('user')} onBlur={() => setFocus('')}
              style={[s.box, s.input, border('user', invalidName)]} maxLength={32}
              placeholder={t('Ví dụ: minh_truong', 'e.g. minh_truong')} placeholderTextColor={colors.muted}
              accessibilityLabel={t('Tên tài khoản', 'Username')} autoComplete="username"
              autoCapitalize="none" autoCorrect={false} returnKeyType="next"
              onSubmitEditing={() => passInput.current?.focus()} />
            {duplicate ? (
              <>
                <Text accessibilityRole="alert" accessibilityLiveRegion="polite" style={alert}>
                  {t('Tên tài khoản này đã được sử dụng. Hãy chọn tên khác.', 'This username is taken. Choose another one.')}
                </Text>
                <Pressable accessibilityRole="button" disabled={account.busy} style={s.touch}
                  onPress={() => { reset(false); passInput.current?.focus(); }}>
                  <Text style={s.link}>{t('Đăng nhập với tên này →', 'Sign in with this username →')}</Text>
                </Pressable>
              </>
            ) : (create || invalidName) && (
              <Text accessibilityLiveRegion="polite" style={invalidName ? alert : s.hint}>
                {t('Dùng 3–32 ký tự gồm chữ không dấu, số hoặc dấu gạch dưới (_).', 'Use 3–32 letters (A–Z), numbers or underscores (_).')}
              </Text>
            )}
          </View>
          <View style={s.field}>
            <Text style={s.label}>{t('Mật khẩu', 'Password')}</Text>
            <View style={[s.box, s.row, border('pass', short)]}>
              <TextInput ref={passInput} value={password} editable={!account.busy} maxLength={128}
                autoComplete={create ? 'new-password' : 'current-password'} secureTextEntry={!visible}
                placeholder={t('Ít nhất 8 ký tự', 'At least 8 characters')} placeholderTextColor={colors.muted}
                accessibilityLabel={t('Mật khẩu', 'Password')} autoCapitalize="none" autoCorrect={false}
                onChangeText={v => { setPassword(v); if (!duplicate) account.clearError(); }}
                onFocus={() => setFocus('pass')} onBlur={() => setFocus('')}
                style={[s.input, s.copy]} returnKeyType="done" onSubmitEditing={submit} />
              <Pressable accessibilityRole="button" disabled={account.busy} style={s.show}
                accessibilityLabel={visible ? t('Ẩn mật khẩu', 'Hide password') : t('Hiện mật khẩu', 'Show password')}
                onPress={() => setVisible(!visible)}>
                <Text style={s.link}>{visible ? t('Ẩn', 'Hide') : t('Hiện', 'Show')}</Text>
              </Pressable>
            </View>
            {short && <Text accessibilityLiveRegion="polite" style={alert}>{t('Mật khẩu cần ít nhất 8 ký tự.', 'Enter at least 8 characters.')}</Text>}
          </View>
          {!!message && !duplicate && <Text accessibilityRole="alert" accessibilityLiveRegion="polite" style={alert}>{message}</Text>}
          <View style={s.note}>
            <Text style={s.hint}>{origin}</Text>
            {origin.startsWith('http:') && <Text style={s.hint}>
              {t('HTTP chỉ dành cho mạng demo riêng. Dùng mật khẩu riêng cho bản demo.', 'Use HTTP only on a private demo network with a demo-only password.')}
            </Text>}
          </View>
          <Pressable accessibilityRole="button" accessibilityState={{ busy: account.busy, disabled: account.busy }}
            disabled={account.busy} style={({ pressed }) => [s.primary, pressed && { opacity: 0.8 }]} onPress={submit}>
            {account.busy && <ActivityIndicator color={colors.accentText} />}
            <Text style={s.primaryText}>{account.busy ? t('Đang xử lý…', 'Please wait…') : create ? t('Tạo tài khoản', 'Create account') : login}</Text>
          </Pressable>
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { backgroundColor: '#121c28', borderColor: '#2b3b49', borderWidth: 1, padding: 16, borderRadius: 22, gap: 14 },
  header: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 48 },
  logo: { width: 48, height: 48, borderRadius: 14 },
  copy: { flex: 1, minWidth: 0 },
  brand: { color: '#c6f36c', fontSize: 11, fontWeight: '800', letterSpacing: 1.8 },
  title: { color: '#f1f5f9', fontSize: 21, fontWeight: '800', marginTop: 3 },
  arrow: { color: '#b7c7d6', fontSize: 24 },
  hint: { color: '#b7c7d6', fontSize: 14, lineHeight: 20 },
  tabs: { backgroundColor: '#0b1119', flexDirection: 'row', borderRadius: 15, padding: 4 },
  tab: { flex: 1, padding: 6, borderRadius: 12, minHeight: 46, justifyContent: 'center', alignItems: 'center' },
  selected: { backgroundColor: '#1d2b39' },
  tabText: { color: '#b7c7d6', textAlign: 'center', fontWeight: '600', fontSize: 15 },
  link: { color: '#c6f36c', fontWeight: '700', fontSize: 15 },
  field: { gap: 6 },
  label: { color: '#f1f5f9', fontWeight: '600', fontSize: 14 },
  box: { backgroundColor: '#0b1119', borderWidth: 1.5, borderRadius: 14 },
  row: { flexDirection: 'row', alignItems: 'center' },
  input: { minHeight: 50, paddingHorizontal: 13, paddingVertical: 10, fontSize: 16, color: '#f1f5f9' },
  touch: { minHeight: 48, justifyContent: 'center' },
  show: { minHeight: 48, minWidth: 48, justifyContent: 'center', paddingHorizontal: 12, maxWidth: '45%' },
  note: { borderLeftWidth: 3, borderColor: '#526778', paddingLeft: 10, gap: 3 },
  primary: { minHeight: 52, padding: 12, borderRadius: 15, backgroundColor: '#c6f36c', flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  primaryText: { color: '#102013', fontSize: 16, fontWeight: '800', textAlign: 'center', flexShrink: 1 },
});
