import type { NavigatorScreenParams } from '@react-navigation/native';

export type MoreStackParams = {
  Menu: undefined;
  Bank: undefined;
  Budget: undefined;
  Goals: undefined;
  Subscriptions: undefined;
  Settings: undefined;
};

export type RootTabParams = {
  Home: undefined;
  Ledger: undefined;
  /** A question to ask straight away. The ID lets the same question be asked twice. */
  Coach: { question: string; requestId: number } | undefined;
  Check: undefined;
  More: NavigatorScreenParams<MoreStackParams> | undefined;
};

declare global {
  namespace ReactNavigation {
    interface RootParamList extends RootTabParams {}
  }
}
