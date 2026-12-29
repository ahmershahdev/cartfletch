import React, { useState } from 'react';
import { View, Text, TextInput, Pressable } from 'react-native';

export default function NativeInput({
  styleSet: s,
  palette,
  label,
  value,
  onChangeText,
  placeholder,
  secureTextEntry = false,
  keyboardType = 'default',
  multiline = false,
  strength = false,
}) {
  const [visible, setVisible] = useState(false);
  const level = !value
    ? 0
    : value.length < 12
      ? 1
      : value.length >= 16 && new Set(value).size >= 10
        ? 4
        : new Set(value).size >= 8
          ? 3
          : 2;
  return (
    <View style={s.field}>
      <Text style={s.label}>{label}</Text>
      <View style={s.inputWrap}>
        <TextInput
          style={[s.input, multiline && s.multiline, secureTextEntry && s.secureInput]}
          accessibilityLabel={label}
          placeholder={placeholder}
          placeholderTextColor={palette.muted}
          value={value}
          onChangeText={onChangeText}
          secureTextEntry={secureTextEntry && !visible}
          keyboardType={keyboardType}
          multiline={multiline}
          autoCapitalize={
            keyboardType === 'email-address' || secureTextEntry ? 'none' : 'sentences'
          }
        />
        {secureTextEntry && (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={visible ? 'Hide password' : 'Show password'}
            onPress={() => setVisible(!visible)}
            style={s.eyeToggle}
          >
            <Text style={s.label}>{visible ? 'Hide' : 'Show'}</Text>
          </Pressable>
        )}
      </View>
      {strength && (
        <View style={s.strengthBox}>
          <View style={s.strengthTrack}>
            {[1, 2, 3, 4].map((n) => (
              <View
                key={n}
                style={[
                  s.strengthBar,
                  {
                    backgroundColor:
                      n <= level
                        ? level === 1
                          ? '#d66d6d'
                          : level === 2
                            ? '#db9c47'
                            : level === 3
                              ? '#559ad6'
                              : '#2b9f8d'
                        : palette.line,
                  },
                ]}
              />
            ))}
          </View>
          <Text style={s.small}>
            {
              [
                'Use 12 or more characters.',
                'Too short.',
                'Fair. Add length.',
                'Good strength.',
                'Strong password.',
              ][level]
            }
          </Text>
        </View>
      )}
    </View>
  );
}
