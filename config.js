// Datos de conexión a Supabase.
// Los encuentras en el panel de Supabase: Project Settings > API.
// La "anon key" es pública por diseño (va en la web); los datos están protegidos
// por el inicio de sesión y las reglas de seguridad de supabase/schema.sql.
// GOOGLE_BOOKS_KEY: sin ella Google Books rechaza las búsquedas y solo se usa Open Library.
// Se crea gratis en console.cloud.google.com (activar "Books API" > Credenciales > Clave de API).
// Conviene limitarla a la web de la app (Restricciones de aplicación > Sitios web).
window.APP_CONFIG = {
  GOOGLE_BOOKS_KEY: 'AIzaSyC4sCuiy0d0RaCmKt3RsVj2IamrMlI0JVk',
  SUPABASE_URL: 'https://kcvzpcvzrhgealfndjwh.supabase.co',
  SUPABASE_ANON_KEY: 'sb_publishable__MbfoN2MLlqv67goTPm17A_Gjw_-NSG',
};
