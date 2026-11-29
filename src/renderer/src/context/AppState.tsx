import {
  createContext,
  useContext,
  useMemo,
  useReducer,
  type Dispatch,
  type ReactNode
} from 'react';
import { initialState, reducer, type AppAction, type AppStateState } from './reducer';

export interface AppContextValue {
  state: AppStateState;
  dispatch: Dispatch<AppAction>;
}

const AppContext = createContext<AppContextValue | null>(null);
// `dispatch` never changes, so components that only dispatch can subscribe to
// this context and skip re-rendering on state changes.
const AppDispatchContext = createContext<Dispatch<AppAction> | null>(null);

export function AppProvider({ children }: { children: ReactNode }) {
  const [state, dispatch] = useReducer(reducer, initialState);
  const value = useMemo(() => ({ state, dispatch }), [state]);
  return (
    <AppDispatchContext.Provider value={dispatch}>
      <AppContext.Provider value={value}>{children}</AppContext.Provider>
    </AppDispatchContext.Provider>
  );
}

export function useApp(): AppContextValue {
  const context = useContext(AppContext);
  if (!context) throw new Error('useApp must be used within AppProvider');
  return context;
}

/** For components that dispatch actions but don't read state. */
export function useAppDispatch(): Dispatch<AppAction> {
  const dispatch = useContext(AppDispatchContext);
  if (!dispatch) throw new Error('useAppDispatch must be used within AppProvider');
  return dispatch;
}
