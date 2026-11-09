/**
 * React Native on the web, for previewing layouts in a browser with `pnpm web`. It is react-native-web
 * plus the react-native-tvos TV APIs that react-native-web lacks. Focus guides render as plain views,
 * and the remote's events never fire. The arrow keys stand in for the D-pad.
 */
import { createElement, type ComponentProps } from 'react';
import { View } from 'react-native-web';

import { installSpatialNavigation } from './spatial-navigation';

export * from 'react-native-web';

// Everything imports react-native, so this runs once, before the app renders.
installSpatialNavigation();

type GuideProps = ComponentProps<typeof View> & {
  autoFocus?: boolean;
  trapFocusUp?: boolean;
  trapFocusDown?: boolean;
  trapFocusLeft?: boolean;
  trapFocusRight?: boolean;
};

export const TVFocusGuideView = ({ autoFocus: _autoFocus, trapFocusUp: _up, trapFocusDown: _down, trapFocusLeft: _left, trapFocusRight: _right, ...props }: GuideProps) =>
  createElement(View, props);

export const useTVEventHandler = () => {};
