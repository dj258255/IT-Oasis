package lab;

import com.zaxxer.hikari.HikariDataSource;
import java.lang.management.GarbageCollectorMXBean;
import java.lang.management.ManagementFactory;
import java.security.MessageDigest;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import javax.sql.DataSource;
import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/**
 * 스케일 업 대 스케일 아웃 실험용 앱. 엔드포인트마다 병목을 하나씩만 둔다.
 *
 * <ul>
 *   <li>/cpu: CPU만 쓴다. 1KB 버퍼를 n번 SHA-256 한다</li>
 *   <li>/db: DB 커넥션만 붙잡는다. SELECT SLEEP 으로 DB 응답 시간을 흉내 내 MySQL CPU는 거의 쓰지 않는다</li>
 *   <li>/wait: 요청 스레드만 붙잡는다. 느린 바깥 API를 Thread.sleep 으로 흉내 낸다</li>
 *   <li>/info: 조건이 실제로 섰는지 확인한다(코어 수, 힙, GC, 풀 크기, 가상 스레드 여부)</li>
 * </ul>
 */
@SpringBootApplication
@RestController
public class App {

    private static final byte[] BUF = new byte[1024];

    private final JdbcTemplate jdbc;
    private final DataSource dataSource;

    public App(JdbcTemplate jdbc, DataSource dataSource) {
        this.jdbc = jdbc;
        this.dataSource = dataSource;
    }

    public static void main(String[] args) {
        SpringApplication.run(App.class, args);
    }

    @GetMapping("/cpu")
    public String cpu(@RequestParam(defaultValue = "200") int n) throws Exception {
        MessageDigest md = MessageDigest.getInstance("SHA-256");
        byte[] out = BUF;
        for (int i = 0; i < n; i++) {
            md.update(out);
            out = md.digest();
            md.update(BUF);
        }
        return Integer.toHexString(out[0] & 0xff);
    }

    @GetMapping("/db")
    public String db(@RequestParam(defaultValue = "20") int ms) {
        jdbc.queryForObject("SELECT SLEEP(?)", Integer.class, ms / 1000.0);
        return "ok";
    }

    @GetMapping("/wait")
    public String waitFor(@RequestParam(defaultValue = "200") int ms) throws InterruptedException {
        Thread.sleep(ms);
        return "ok";
    }

    @GetMapping("/info")
    public Map<String, Object> info() throws Exception {
        // Hikari 는 첫 커넥션 요청 때 풀을 띄운다. 여기서 한 번 열어 풀 크기를 실제 값으로 보고한다
        try (var c = dataSource.getConnection()) {
            c.isValid(1);
        }
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("host", System.getenv().getOrDefault("HOSTNAME", "?"));
        m.put("availableProcessors", Runtime.getRuntime().availableProcessors());
        m.put("maxHeapMb", Runtime.getRuntime().maxMemory() / 1024 / 1024);
        List<String> gcs = ManagementFactory.getGarbageCollectorMXBeans().stream()
                .map(GarbageCollectorMXBean::getName).toList();
        m.put("gc", gcs);
        m.put("requestThreadVirtual", Thread.currentThread().isVirtual());
        m.put("requestThreadName", Thread.currentThread().getName());
        if (dataSource instanceof HikariDataSource h) {
            m.put("hikariMaxPool", h.getMaximumPoolSize());
            m.put("hikariTotal", h.getHikariPoolMXBean().getTotalConnections());
        }
        return m;
    }
}
