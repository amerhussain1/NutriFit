import React, { useEffect, useRef, useState } from 'react';
import { StyleSheet, Animated, Dimensions } from 'react-native';
import BootSplash from 'react-native-bootsplash';
import LinearGradient from 'react-native-linear-gradient';

const { width } = Dimensions.get('window');

interface AnimatedSplashScreenProps {
  onAnimationEnd: () => void;
  isReady?: boolean;
}

export const AnimatedSplashScreen = ({
  onAnimationEnd,
  isReady = true,
}: AnimatedSplashScreenProps) => {
  const logoScale = useRef(new Animated.Value(0.1)).current;
  const logoOpacity = useRef(new Animated.Value(0)).current;
  const screenOpacity = useRef(new Animated.Value(1)).current;
  const [logoDone, setLogoDone] = useState(false);
  const hasExited = useRef(false);
  const onAnimationEndRef = useRef(onAnimationEnd);
  useEffect(() => {
    onAnimationEndRef.current = onAnimationEnd;
  });

  useEffect(() => {
    BootSplash.hide({ fade: false });
    Animated.parallel([
      Animated.timing(logoScale, {
        toValue: 1.8,
        duration: 1500,
        useNativeDriver: true,
      }),
      Animated.timing(logoOpacity, {
        toValue: 1,
        duration: 500,
        useNativeDriver: true,
      }),
    ]).start(() => setLogoDone(true));
  }, [logoScale, logoOpacity]);

  useEffect(() => {
    if (!logoDone || !isReady || hasExited.current) {
      return;
    }
    hasExited.current = true;
    const timer = setTimeout(() => {
      Animated.timing(screenOpacity, {
        toValue: 0,
        duration: 300,
        useNativeDriver: true,
      }).start(() => {
        onAnimationEndRef.current();
      });
    }, 800);
    return () => clearTimeout(timer);
  }, [logoDone, isReady, screenOpacity]);

  return (
    <Animated.View style={[styles.container, { opacity: screenOpacity }]}>
      <LinearGradient colors={['#FFF7D6', '#FFF7D6']} style={styles.gradient}>
        <Animated.Image
          source={require('../../../assets/appIcon.png')}
          style={[
            styles.logo,
            {
              opacity: logoOpacity,
              transform: [{ scale: logoScale }],
            },
          ]}
          resizeMode="contain"
        />
      </LinearGradient>
    </Animated.View>
  );
};

export default AnimatedSplashScreen;

const styles = StyleSheet.create({
  container: {
    ...StyleSheet.absoluteFill,
    zIndex: 99999,
  },
  gradient: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  logo: {
    width: width * 0.45,
    height: width * 0.45,
  },
});
