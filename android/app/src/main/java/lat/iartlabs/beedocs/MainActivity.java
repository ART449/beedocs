// © 2026 iArtLabs / Javier Arturo Torres Casillas
// BeeDocs para Android: un WebView que abre un servidor BeeDocs (el tuyo, en tu red o Tailscale).
package lat.iartlabs.beedocs;

import android.app.Activity;
import android.app.AlertDialog;
import android.content.Intent;
import android.content.SharedPreferences;
import android.graphics.Bitmap;
import android.os.Bundle;
import android.text.InputType;
import android.view.Gravity;
import android.view.Menu;
import android.view.MenuItem;
import android.view.ViewGroup;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Button;
import android.widget.EditText;
import android.widget.LinearLayout;
import android.widget.TextView;
import android.widget.Toast;
import com.google.zxing.integration.android.IntentIntegrator;
import com.google.zxing.integration.android.IntentResult;

public class MainActivity extends Activity {
    private static final String DEFECTO = "http://127.0.0.1:3880";
    private SharedPreferences prefs;
    private WebView web;

    @Override protected void onCreate(Bundle b) {
        super.onCreate(b);
        prefs = getSharedPreferences("beedocs", MODE_PRIVATE);
        web = new WebView(this);
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setMixedContentMode(WebSettings.MIXED_CONTENT_ALWAYS_ALLOW);
        web.setWebViewClient(new WebViewClient() {
            @Override public void onPageStarted(WebView v, String u, Bitmap f) { setTitle("BeeDocs"); }
            @Override public void onReceivedError(WebView v, WebResourceRequest r, WebResourceError e) {
                if (r.isForMainFrame()) {
                    bienvenida("No encuentro tu computadora", "Revisa que esté prendida y que tu celular tenga internet. Si cambiaste de computadora, escanea otra vez.");
                }
            }
        });
        cargar();
    }

    private void cargar() {
        String u = prefs.getString("url", null);
        if (u == null) bienvenida("Conecta tu computadora", "En BeeDocs de tu computadora abre «Conectar celular» y escanea el código que aparece.");
        else abrir(u);
    }

    private void abrir(String u) {
        setContentView(web, new ViewGroup.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
        web.loadUrl(u);
    }

    private void bienvenida(String titulo, String texto) {
        LinearLayout caja = new LinearLayout(this);
        caja.setOrientation(LinearLayout.VERTICAL);
        caja.setGravity(Gravity.CENTER);
        int p = (int) (28 * getResources().getDisplayMetrics().density);
        caja.setPadding(p, p, p, p);
        TextView t = new TextView(this), d = new TextView(this);
        t.setText(titulo); t.setTextSize(24); t.setGravity(Gravity.CENTER);
        d.setText(texto); d.setTextSize(16); d.setGravity(Gravity.CENTER); d.setPadding(0, p / 2, 0, p);
        Button b = new Button(this);
        b.setText("Escanear código"); b.setTextSize(18); b.setOnClickListener(v -> escanear());
        caja.addView(t); caja.addView(d); caja.addView(b);
        if (prefs.contains("url")) {
            Button r = new Button(this);
            r.setText("Reintentar"); r.setOnClickListener(v -> cargar());
            caja.addView(r);
        }
        setContentView(caja);
    }

    private void escanear() {
        new IntentIntegrator(this).setDesiredBarcodeFormats(IntentIntegrator.QR_CODE)
            .setPrompt("Apunta al código de tu computadora").setBeepEnabled(false).setOrientationLocked(false).initiateScan();
    }

    @Override protected void onActivityResult(int pedido, int resultado, Intent datos) {
        IntentResult r = IntentIntegrator.parseActivityResult(pedido, resultado, datos);
        if (r == null) { super.onActivityResult(pedido, resultado, datos); return; }
        String c = r.getContents();
        if (c == null) return;
        int i = c.indexOf("/#/emparejar/");
        if (i < 0 || !(c.startsWith("http://") || c.startsWith("https://"))) {
            Toast.makeText(this, "Ese código no es de BeeDocs.", Toast.LENGTH_LONG).show();
            return;
        }
        prefs.edit().putString("url", c.substring(0, i)).apply();
        web.clearHistory();
        abrir("about:blank"); // a new # on the same page would not reload it
        web.post(() -> web.loadUrl(c));
    }

    @Override public boolean onCreateOptionsMenu(Menu m) {
        m.add(0, 1, 0, "Recargar");
        m.add(0, 3, 1, "Conectar computadora");
        m.add(0, 2, 2, "Escribir dirección…");
        return true;
    }

    @Override public boolean onOptionsItemSelected(MenuItem i) {
        if (i.getItemId() == 1) { cargar(); return true; }
        if (i.getItemId() == 3) { escanear(); return true; }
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
