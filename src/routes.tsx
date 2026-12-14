import { createBrowserRouter } from 'react-router-dom'
import { Layout } from '@/components/Layout'
import { HomePage } from '@/pages/Home/HomePage'
import { LearnPage } from '@/pages/Learn/LearnPage'
import { PracticePage } from '@/pages/Practice/PracticePage'
import { ProgressPage } from '@/pages/Progress/ProgressPage'
import { SettingsPage } from '@/pages/Settings/SettingsPage'
import { MultiVehiclePlaygroundPage } from '@/pages/Dev/MultiVehiclePlaygroundPage'

export const router = createBrowserRouter([
  {
    path: '/',
    element: <Layout />,
    children: [
      { index: true, element: <HomePage /> },
      { path: 'learn', element: <LearnPage /> },
      { path: 'practice', element: <PracticePage /> },
      { path: 'progress', element: <ProgressPage /> },
      { path: 'settings', element: <SettingsPage /> },
      { path: 'dev', element: <MultiVehiclePlaygroundPage /> },
    ],
  },
])
