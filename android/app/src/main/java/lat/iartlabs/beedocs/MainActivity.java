// © 2026 iArtLabs / Javier Arturo Torres Casillas
// BeeDocs para Android: un WebView que abre un servidor BeeDocs (el tuyo, en tu red o Tailscale).
package lat.iartlabs.beedocs;

import android.app.Activity;
import android.app.AlertDialog;
import android.content.SharedPreferences;
import android.graphics.Color;
import android.graphics.Insets;
import android.os.Build;
import android.os.Bundle;
import android.text.InputType;
import android.view.View;
import android.view.WindowInsets;
import android.view.WindowInsetsController;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.EditText;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.TextView;

public class MainActivity extends Activity {
    private static final String DEFECTO = "http://127.0.0.1:3880";
    private SharedPreferences prefs;
    private static final String VERSION = "0.4.0";
    private WebView web;

    @Override protected void onCreate(Bundle b) {
        super.onCreate(b);
        prefs = getSharedPreferences("beedocs", MODE_PRIVATE);
        web = new WebView(this);
        FrameLayout marco = new FrameLayout(this);
        marco.setBackgroundColor(Color.rgb(0xf3, 0xf1, 0xea));
        marco.addView(web, new FrameLayout.LayoutParams(FrameLayout.LayoutParams.MATCH_PARENT, FrameLayout.LayoutParams.MATCH_PARENT));
        setContentView(marco);
        respetarBordes(marco);
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setMixedContentMode(WebSettings.MIXED_CONTENT_ALWAYS_ALLOW);
        s.setUserAgentString(s.getUserAgentString() + " BeeDocsApp/" + VERSION); // la página enseña "Cambiar servidor" solo aquí
        web.setWebChromeClient(new WebChromeClient()); // sin esto prompt(), confirm() y alert() no salen
        web.setWebViewClient(new WebViewClient() {
            @Override public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) {
                if (!"beedocs".equals(r.getUrl().getScheme())) return false;
                if ("servidor".equals(r.getUrl().getHost()) && r.hasGesture()) pedirServidor();
                return true;
            }
            @Override public void onReceivedError(WebView v, WebResourceRequest r, WebResourceError e) {
                if (r.isForMainFrame()) {
                    String u = prefs.getString("url", DEFECTO);
                    v.loadDataWithBaseURL(null, "<body style='font-family:sans-serif;padding:24px'><h2>BeeDocs no alcanza el servidor</h2><p>" + escapar(u)
                        + "</p><p>" + escapar(String.valueOf(e.getDescription()))
                        + "</p><p>Arranca BeeDocs en esa dirección o cámbiala aquí.</p><p><a href='beedocs://servidor' style='display:inline-block;padding:14px 20px;border-radius:8px;background:#f5b700;color:#1d1d1b;text-decoration:none;font-weight:bold'>Cambiar servidor</a></p></body>", "text/html", "utf-8", null);
                }
            }
        });
        cargar();
    }

    private static String escapar(String t) { return t.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;"); }

    private void cargar() { web.loadUrl(prefs.getString("url", DEFECTO)); }

    // Desde Android 15 la app se dibuja debajo de la barra de estado, la de gestos y el teclado.
    // Este marco deja la página adentro de lo que sí se ve, para que nada salga cortado.
    private void respetarBordes(FrameLayout marco) {
        marco.setOnApplyWindowInsetsListener((v, in) -> {
            if (Build.VERSION.SDK_INT >= 30) {
                Insets b = in.getInsets(WindowInsets.Type.systemBars() | WindowInsets.Type.displayCutout() | WindowInsets.Type.ime());
                v.setPadding(b.left, b.top, b.right, b.bottom);
                return WindowInsets.CONSUMED;
            }
            v.setPadding(in.getSystemWindowInsetLeft(), in.getSystemWindowInsetTop(), in.getSystemWindowInsetRight(), in.getSystemWindowInsetBottom());
            return in.consumeSystemWindowInsets();
        });
        // Fondo claro: iconos oscuros en la barra de estado.
        if (Build.VERSION.SDK_INT >= 30) {
            int claro = WindowInsetsController.APPEARANCE_LIGHT_STATUS_BARS | WindowInsetsController.APPEARANCE_LIGHT_NAVIGATION_BARS;
            WindowInsetsController c = getWindow().getInsetsController();
            if (c != null) c.setSystemBarsAppearance(claro, claro);
        } else {
            marco.setSystemUiVisibility(View.SYSTEM_UI_FLAG_LAYOUT_STABLE | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN | View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR);
        }
        if (Build.VERSION.SDK_INT < 35) { getWindow().setStatusBarColor(Color.rgb(0xf3, 0xf1, 0xea)); }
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
        if (web.canGoBack()) { web.goBack(); return; }
        new AlertDialog.Builder(this).setTitle("BeeDocs")
            .setItems(new String[] { "Recargar", "Cambiar servidor", "Salir" }, (d, i) -> {
                if (i == 0) web.reload(); else if (i == 1) pedirServidor(); else finish();
            }).show();
    }
}
