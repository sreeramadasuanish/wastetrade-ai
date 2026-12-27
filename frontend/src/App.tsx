import { RouterProvider } from 'react-router-dom';
import { appRouter } from './routes/AppRoutes';
import { AuthProvider } from './context/AuthContext';


export function App() {
  return (
    <AuthProvider>
      <RouterProvider router={appRouter} />
    </AuthProvider>
  );
}

export default App;
