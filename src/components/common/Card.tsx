import React from 'react';
import { Pressable, StyleSheet, View, type ViewStyle } from 'react-native';
import { useAppTheme } from '../../theme';

type Props = {
  children: React.ReactNode;
  style?: ViewStyle;
  padded?: boolean;
  elevated?: boolean;
  onPress?: () => void;
};

export default function Card({ children, style, padded = true, elevated = false, onPress }: Props) {
  const theme = useAppTheme();
  // onPress was declared in Props but never wired up, so every Card with
  // onPress (Favorites, Grocery) looked tappable and did nothing.
  if (!onPress) {
    return (
      <View
        style={[
          styles.card,
          {
            backgroundColor: elevated ? theme.colors.surfaceElevated : theme.colors.surface,
            borderColor: theme.colors.border,
            shadowColor: theme.colors.shadow,
          },
          padded && styles.padded,
          elevated && styles.elevated,
          style,
        ]}
      >
        {children}
      </View>
    );
  }
  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [
        styles.card,
        {
          backgroundColor: elevated ? theme.colors.surfaceElevated : theme.colors.surface,
          borderColor: theme.colors.border,
          shadowColor: theme.colors.shadow,
          opacity: pressed ? 0.85 : 1,
        },
        padded && styles.padded,
        elevated && styles.elevated,
        style,
      ]}
    >
      {children}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    borderRadius: 20,
    borderWidth: StyleSheet.hairlineWidth,
    overflow: 'hidden',
  },
  padded: { padding: 16 },
  elevated: {
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.06,
    shadowRadius: 20,
    elevation: 3,
  },
});
