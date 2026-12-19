// © 2026 iArtLabs / Javier Arturo Torres Casillas
// BeeDocs para Android: un WebView que abre un servidor BeeDocs (el tuyo, en tu red o Tailscale).
package lat.iartlabs.beedocs;

import android.app.Activity;
import android.app.AlertDialog;
import android.content.SharedPreferences;
import android.graphics.Bitmap;
import android.os.Bundle;
import android.text.InputType;
import android.view.Menu;
import android.view.MenuItem;
import android.view.ViewGroup;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.EditText;
import android.widget.LinearLayout;
import android.widget.TextView;

public class MainActivity extends Activity {
    private static final String DEFECTO = "http://127.0.0.1:3880";
    private SharedPreferences prefs;
    private WebView web;

    @Override protected void onCreate(Bundle b) {
        super.onCreate(b);
        prefs = getSharedPreferences("beedocs", MODE_PRIVATE);
        web = new WebView(this);
        setContentView(web, new ViewGroup.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setMixedContentMode(WebSettings.MIXED_CONTENT_ALWAYS_ALLOW);
        web.setWebViewClient(new WebViewClient() {
            @Override public void onPageStarted(WebView v, String u, Bitmap f) { setTitle("BeeDocs"); }
            @Override public void onReceivedError(WebView v, WebResourceRequest r, WebResourceError e) {
                if (r.isForMainFrame()) {
                    String u = prefs.getString("url", DEFECTO);
                    v.loadDataWithBaseURL(null, "<body style='font-family:sans-serif;padding:24px'><h2>BeeDocs no alcanza el servidor</h2><p>" + escapar(u)
                        + "</p><p>" + escapar(String.valueOf(e.getDescription()))
                        + "</p><p>Arranca BeeDocs en esa dirección o cambia el servidor en el menú (⋮ → Servidor).</p></body>", "text/html", "utf-8", null);
                }
            }
        });
        cargar();
    }

    private static String escapar(String t) { return t.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;"); }

    private void cargar() { web.loadUrl(prefs.getString("url", DEFECTO)); }

    @Override public boolean onCreateOptionsMenu(Menu m) {
        m.add(0, 1, 0, "Recargar");
        m.add(0, 2, 1, "Servidor…");
        return true;
    }

    @Override public boolean onOptionsItemSelected(MenuItem i) {
        if (i.getItemId() == 1) { web.reload(); return true; }
        if (i.getItemId() == 2) { pedirServidor(); return true; }
        return super.onOptionsItemSelected(i);
    }

    private void pedirServidor() {
        LinearLayout caja = new LinearLayout(this);
        caja.setOrientation(LinearLayout.VERTICAL);
        int p = (int) (20 * getResources().getDisplayMetrics().density);
        caja.setPadding(p, p / 2, p, 0);
        TextView ayuda = new TextView(this);
        ayuda.setText("Dirección de tu servidor BeeDocs (ej. http://127.0.0.1:3880, o la de Necua por Tailscale, ej. http://100.x.y.z:3880)");
        final EditText campo = new EditText(this);
        campo.setInputType(InputType.TYPE_TEXT_VARIATION_URI);
        campo.setText(prefs.getString("url", DEFECTO));
        caja.addView(ayuda);
        caja.addView(campo);
        new AlertDialog.Builder(this).setTitle("Servidor BeeDocs").setView(caja)
            .setPositiveButton("Guardar", (d, w) -> {
                String u = campo.getText().toString().trim();
                if (u.isEmpty()) u = DEFECTO;
                if (!u.startsWith("http://") && !u.startsWith("https://")) u = "http://" + u;
                prefs.edit().putString("url", u).apply();
                cargar();
            })
            .setNeutralButton("Por defecto", (d, w) -> { prefs.edit().putString("url", DEFECTO).apply(); cargar(); })
            .setNegativeButton("Cancelar", null).show();
    }

    @Override public void onBackPressed() {
        if (web.canGoBack()) web.goBack(); else super.onBackPressed();
    }
}
