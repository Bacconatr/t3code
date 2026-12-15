import type { IconButtonProps } from "./IconButton.types";
import { NativeThemeHost } from "./NativeThemeHost.android";
import {
  FilledIconButton,
  FilledTonalIconButton,
  IconToggleButton,
  IconButton as ComposeIconButton,
} from "@expo/ui/jetpack-compose";
import { semantics, size } from "@expo/ui/jetpack-compose/modifiers";
import { View } from "react-native";

import { useControlTheme } from "./useControlTheme";
import { useAndroidControlSizing } from "./useAndroidControlSizing";
import { SymbolView } from "./AppSymbol";

export function IconButton(props: IconButtonProps) {
  const { colors } = useControlTheme();
  const { iconSize, buttonSize } = useAndroidControlSizing();
  const variant = props.variant ?? "standard";
  const Component =
    variant === "standard"
      ? ComposeIconButton
      : variant === "tonal"
        ? FilledTonalIconButton
        : FilledIconButton;
  const containerColor =
    variant === "primary"
      ? colors["--color-primary"]
      : variant === "danger"
        ? colors["--color-danger"]
        : colors["--color-secondary"];
  const iconTint = props.disabled
    ? "accent-icon-subtle"
    : variant === "primary"
      ? "accent-primary-foreground"
      : variant === "danger"
        ? "accent-danger-foreground"
        : variant === "tonal"
          ? "accent-secondary-foreground"
          : (props.tintColorClassName ?? "accent-foreground");
  const button = {
    enabled: !props.disabled,
    modifiers: [
      size(buttonSize, buttonSize),
      semantics({ contentDescription: props.accessibilityLabel }),
    ],
    colors:
      variant === "standard"
        ? undefined
        : { containerColor, disabledContainerColor: colors["--color-subtle-strong"] },
  };
  return (
    <View style={{ width: buttonSize, height: buttonSize }}>
      <NativeThemeHost
        ignoreSafeAreaKeyboardInsets
        style={{ width: buttonSize, height: buttonSize }}
      >
        {props.selected === undefined ? (
          <Component {...button} onClick={props.onPress}>
            {null}
          </Component>
        ) : (
          <IconToggleButton {...button} checked={props.selected} onCheckedChange={props.onPress}>
            {null}
          </IconToggleButton>
        )}
      </NativeThemeHost>
      {/* Keep RN SVG measurement outside Compose; the native button owns touch and ripple. */}
      <View
        importantForAccessibility="no-hide-descendants"
        pointerEvents="none"
        className="absolute inset-0 items-center justify-center"
      >
        <SymbolView
          name={props.icon === "ellipsis" ? { ios: "ellipsis", android: "more_vert" } : props.icon}
          size={iconSize * (props.iconScale ?? 1)}
          tintColorClassName={iconTint}
          type="monochrome"
        />
      </View>
    </View>
  );
}
