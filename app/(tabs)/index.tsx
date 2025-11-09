import { StyleSheet, View } from 'react-native';
import { AudioOrbComponent } from '@/components/AudioOrbComponent';

export default function HomeScreen() {
  return (
    <View style={styles.container}>
      <AudioOrbComponent />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
});
