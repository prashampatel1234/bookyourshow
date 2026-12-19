import { create } from "zustand";

interface CityState {
  city: string;
  setCity: (city: string) => void;
}

export const useCityStore = create<CityState>((set) => ({
  city: "Ahmedabad",
  // The app only covers Ahmedabad, so a request for another city is ignored
  setCity: () => set({ city: "Ahmedabad" }),
}));
