/**
 * React Native for tests: react-native-web, which renders to the DOM, plus react-native-tvos's TV
 * APIs it lacks. Focus guides render as plain views; TV remote events never fire.
 */
import { createElement, type ComponentProps } from 'react';
import { View } from 'react-native-web';

export * from 'react-native-web';

export const TVFocusGuideView = ({ autoFocus: _autoFocus, trapFocusUp: _up, trapFocusDown: _down, trapFocusLeft: _left, trapFocusRight: _right, ...props }: ComponentProps<typeof View> & Record<string, unknown>) =>
  createElement(View, props);

export const useTVEventHandler = () => {};
