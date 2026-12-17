import { createContext, useContext } from 'react'

export interface SettingInfo {
  title: string
  description: string
  defaultValue?: string
  detail?: string
}

export const SettingInfoContext = createContext<(info: SettingInfo) => void>(() => {})

export function useSettingInfo(info: SettingInfo) {
  const select = useContext(SettingInfoContext)
  return {
    onFocus: () => select(info),
    onPointerEnter: () => select(info),
  }
}
