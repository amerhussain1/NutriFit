import React, { useEffect } from 'react';
import {
  Dimensions,
  ImageBackground,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import LinearGradient from 'react-native-linear-gradient';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useTranslation } from 'react-i18next';
import Screen from '../../components/common/Screen';
import Button from '../../components/common/Button';
import ErrorBanner from '../../components/common/ErrorBanner';
import { useAppDispatch, useAppSelector } from '../../store/hooks';
import { clearAuthError, loginDemo, loginWithGoogle } from '../../store/slices/authSlice';
import { useAppTheme } from '../../theme';
import type { AuthStackParamList } from '../../navigation/types';

type Props = NativeStackScreenProps<AuthStackParamList, 'Welcome'>;

const { width, height } = Dimensions.get('window');
const scale = (size: number) => (width / 375) * size;
const verticalScale = (size: number) => (height / 812) * size;
const moderateScale = (size: number, factor = 0.5) =>
  size + (scale(size) - size) * factor;

// Vibrant healthy meal bowl photography from Unsplash
const HERO_IMAGE_URI =
  'https://images.unsplash.com/photo-1546069901-ba9599a7e63c?auto=format&fit=crop&w=1080&q=80';

export default function WelcomeScreen({ navigation }: Props) {
  const theme = useAppTheme();
  const { t } = useTranslation();
  const dispatch = useAppDispatch();
  const { error, pending } = useAppSelector(state => state.auth);

  const isDark = Boolean(theme.dark);
  const surfaceBg = theme.colors.surface ?? (isDark ? '#18181B' : '#FFFFFF');
  const subtleBg = isDark ? 'rgba(255, 255, 255, 0.05)' : 'rgba(0, 0, 0, 0.03)';
  const borderCol = theme.colors.border ?? (isDark ? 'rgba(255, 255, 255, 0.12)' : 'rgba(0, 0, 0, 0.08)');

  useEffect(() => {
    dispatch(clearAuthError());
  }, [dispatch]);

  return (
    <Screen scroll contentStyle={styles.content}>
      {/* Top Visual Hero Banner */}
      <View style={styles.heroWrapper}>
        <ImageBackground
          source={{ uri: HERO_IMAGE_URI }}
          style={styles.heroBanner}
          imageStyle={styles.heroBannerImage}
          resizeMode="cover"
        >
          <LinearGradient
            colors={[
              'rgba(10, 12, 16, 0.30)',
              'rgba(10, 12, 16, 0.62)',
              theme.colors.background,
            ]}
            locations={[0, 0.62, 1]}
            style={styles.heroGradient}
          >
            {/* Floating AI Pill */}
            <View style={styles.topBadge}>
              <View
                style={[
                  styles.pulseDot,
                  { backgroundColor: theme.colors.primary },
                ]}
              />
              <Text style={styles.topBadgeText}>SMART NUTRITION • AI</Text>
            </View>

            {/* Bottom Brand Pill Inside Hero */}
            <View
              style={[
                styles.brandPill,
                {
                  backgroundColor: isDark
                    ? 'rgba(24, 24, 27, 0.78)'
                    : 'rgba(255, 255, 255, 0.90)',
                  borderColor: borderCol,
                },
              ]}
            >
              <Text style={[styles.brand, { color: theme.colors.primary }]}>
                {t('app.name')}
              </Text>
            </View>
          </LinearGradient>
        </ImageBackground>

        {/* Headline & Value Props */}
        <View style={styles.copySection}>
          <Text style={[styles.title, { color: theme.colors.text }]}>
            {t('auth.welcomeTitle')}
          </Text>
          <Text style={[styles.body, { color: theme.colors.textMuted }]}>
            {t('auth.welcomeBody')}
          </Text>

          <View style={styles.chipsRow}>
            <View
              style={[
                styles.chip,
                {
                  backgroundColor: `${theme.colors.primary}18`,
                  borderColor: `${theme.colors.primary}38`,
                },
              ]}
            >
              <Text style={[styles.chipText, { color: theme.colors.primary }]}>
                🥗 Tailored Meal Plans
              </Text>
            </View>
            <View
              style={[
                styles.chip,
                {
                  backgroundColor: `${theme.colors.primary}18`,
                  borderColor: `${theme.colors.primary}38`,
                },
              ]}
            >
              <Text style={[styles.chipText, { color: theme.colors.primary }]}>
                📊 Macro & Budget Sync
              </Text>
            </View>
          </View>
        </View>
      </View>

      {/* Theme-Aware Action Card */}
      <View
        style={[
          styles.actionCard,
          {
            backgroundColor: surfaceBg,
            borderColor: borderCol,
            shadowOpacity: isDark ? 0 : 0.06,
            elevation: isDark ? 0 : 4,
          },
        ]}
      >
        <ErrorBanner message={error} onClose={() => dispatch(clearAuthError())} />

        <Button
          title={t('auth.getStarted')}
          icon="arrow-forward"
          onPress={() => navigation.navigate('Register')}
        />

        <View style={styles.spacer} />

        <Button
          title={t('auth.google')}
          variant="outline"
          icon="logo-google"
          loading={pending}
          onPress={() => dispatch(loginWithGoogle())}
        />

        {/* Divider */}
        <View style={styles.dividerRow}>
          <View style={[styles.dividerLine, { backgroundColor: borderCol }]} />
          <Text style={[styles.dividerText, { color: theme.colors.textMuted }]}>
            OR TRY INSTANTLY
          </Text>
          <View style={[styles.dividerLine, { backgroundColor: borderCol }]} />
        </View>

        {/* Demo Sandbox Box */}
        <View
          style={[
            styles.demoBox,
            {
              backgroundColor: subtleBg,
              borderColor: borderCol,
            },
          ]}
        >
          <Button
            title={t('auth.demoButton')}
            variant="secondary"
            icon="flask-outline"
            onPress={() => dispatch(loginDemo())}
          />
          <Text style={[styles.demoNote, { color: theme.colors.textMuted }]}>
            {t('auth.demoBody')}
          </Text>
        </View>

        {/* Sign In Link */}
        <View style={styles.loginFooter}>
          <Button
            title={t('auth.alreadyHaveAccount')}
            variant="ghost"
            onPress={() => navigation.navigate('Login')}
          />
        </View>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: {
    flexGrow: 1,
    justifyContent: 'space-between',
    paddingBottom: verticalScale(20),
  },
  heroWrapper: {
    alignItems: 'center',
  },
  heroBanner: {
    width: '100%',
    height: verticalScale(235),
  },
  heroBannerImage: {
    borderBottomLeftRadius: scale(28),
    borderBottomRightRadius: scale(28),
  },
  heroGradient: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: verticalScale(16),
    paddingBottom: verticalScale(10),
  },
  topBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(15, 23, 42, 0.62)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.22)',
    paddingHorizontal: scale(12),
    paddingVertical: verticalScale(6),
    borderRadius: scale(20),
  },
  pulseDot: {
    width: scale(7),
    height: scale(7),
    borderRadius: scale(4),
    marginRight: scale(7),
  },
  topBadgeText: {
    color: '#FFFFFF',
    fontSize: moderateScale(10.5),
    fontWeight: '700',
    letterSpacing: 1,
  },
  brandPill: {
    paddingHorizontal: scale(16),
    paddingVertical: verticalScale(6),
    borderRadius: scale(18),
    borderWidth: 1,
  },
  brand: {
    fontSize: moderateScale(14),
    fontWeight: '900',
    letterSpacing: 1.1,
    textTransform: 'uppercase',
  },
  copySection: {
    alignItems: 'center',
    paddingHorizontal: scale(18),
    marginTop: verticalScale(10),
  },
  title: {
    fontSize: moderateScale(26),
    lineHeight: moderateScale(32),
    fontWeight: '900',
    textAlign: 'center',
    marginTop: verticalScale(4),
    letterSpacing: -0.4,
  },
  body: {
    fontSize: moderateScale(14),
    lineHeight: moderateScale(20),
    textAlign: 'center',
    marginTop: verticalScale(8),
    paddingHorizontal: scale(6),
  },
  chipsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    gap: scale(8),
    marginTop: verticalScale(14),
  },
  chip: {
    paddingHorizontal: scale(11),
    paddingVertical: verticalScale(5),
    borderRadius: scale(14),
    borderWidth: 1,
  },
  chipText: {
    fontSize: moderateScale(11.5),
    fontWeight: '700',
  },
  actionCard: {
    marginTop: verticalScale(20),
    marginHorizontal: scale(14),
    padding: scale(18),
    borderRadius: scale(24),
    borderWidth: 1,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 6 },
    shadowRadius: 14,
  },
  spacer: {
    height: verticalScale(10),
  },
  dividerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginVertical: verticalScale(14),
  },
  dividerLine: {
    flex: 1,
    height: 1,
  },
  dividerText: {
    fontSize: moderateScale(10.5),
    fontWeight: '700',
    letterSpacing: 0.8,
    marginHorizontal: scale(10),
  },
  demoBox: {
    padding: scale(12),
    borderRadius: scale(16),
    borderWidth: 1,
  },
  demoNote: {
    fontSize: moderateScale(11.5),
    textAlign: 'center',
    marginTop: verticalScale(8),
    lineHeight: moderateScale(16),
  },
  loginFooter: {
    marginTop: verticalScale(8),
    alignItems: 'center',
  },
});