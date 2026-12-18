"use client";

import { createContext, useContext, useState, type ReactNode } from "react";

export type ClassroomNavigation = {
  title?: string;
  items: { id: string; label: string; badge?: number }[];
  activeId: string;
  onSelect: (id: string) => void;
  onBack: () => void;
};

const Context = createContext<{
  navigation: ClassroomNavigation | null;
  setNavigation: (navigation: ClassroomNavigation | null) => void;
}>({ navigation: null, setNavigation: () => undefined });

export function ClassroomNavigationProvider({ children }: { children: ReactNode }) {
  const [navigation, setNavigation] = useState<ClassroomNavigation | null>(null);
  return <Context.Provider value={{ navigation, setNavigation }}>{children}</Context.Provider>;
}

export function useClassroomNavigation() {
  return useContext(Context);
}
