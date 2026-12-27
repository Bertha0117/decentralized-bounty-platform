package com.bounty.platform.file;

import com.bounty.platform.common.*;
import java.nio.*;
import java.nio.charset.*;
import java.nio.file.*;
import java.time.Instant;
import java.util.*;
import org.springframework.core.env.Environment;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.web.multipart.MultipartFile;

@Service
public class FileService {
  private static final Set<String> BLOCKED_EXECUTABLE_EXTENSIONS =
      Set.of(".exe", ".dll", ".msi", ".com", ".bat", ".cmd", ".scr");

  private final JdbcTemplate db;
  private final Path storage;

  public FileService(JdbcTemplate db, Environment env) throws Exception {
    this.db = db;
    storage = Path.of(env.getRequiredProperty("app.storage")).toAbsolutePath().normalize();
    Files.createDirectories(storage);
  }

  public Map<String, Object> upload(String owner, MultipartFile file) throws Exception {
    if (file.isEmpty()) throw Problem.bad("文件不能为空");
    if (file.getSize() > 10 * 1024 * 1024) throw new Problem(413, "FILE_TOO_LARGE", "文件不得超过10MiB");
    byte[] bytes = file.getBytes();
    String original =
        file.getOriginalFilename() == null
            ? "download"
            : file.getOriginalFilename().replace('\\', '/');
    original = original.substring(original.lastIndexOf('/') + 1).replaceAll("[\\p{Cntrl}]", "");
    if (original.isBlank() || original.length() > 255) throw Problem.bad("文件名长度错误");
    String lower = original.toLowerCase(Locale.ROOT);
    if (BLOCKED_EXECUTABLE_EXTENSIONS.stream().anyMatch(lower::endsWith))
      throw new Problem(415, "FILE_TYPE_NOT_ALLOWED", "不允许上传可执行文件");
    String type = detect(bytes);
    String id = UUID.randomUUID().toString(),
        hash = Values.digest(bytes),
        now = Instant.now().toString();
    Path target = path(id);
    Files.write(target, bytes, StandardOpenOption.CREATE_NEW);
    try {
      db.update(
          "INSERT INTO"
              + " file_info(id,owner_address,original_name,content_type,size_bytes,sha256,created_at)"
              + " VALUES(?,?,?,?,?,?,?)",
          id,
          owner,
          original,
          type,
          bytes.length,
          hash,
          now);
    } catch (RuntimeException e) {
      Files.deleteIfExists(target);
      throw e;
    }
    return Values.fields(
        "id",
        id,
        "originalName",
        original,
        "contentType",
        type,
        "sizeBytes",
        bytes.length,
        "sha256",
        hash,
        "createdAt",
        now);
  }

  private String detect(byte[] b) {
    if (b.length >= 2
        && ((b[0] == 'M' && b[1] == 'Z')
            || (b.length >= 4
                && b[0] == 0x7f
                && b[1] == 'E'
                && b[2] == 'L'
                && b[3] == 'F')))
      throw new Problem(415, "FILE_TYPE_NOT_ALLOWED", "不允许上传可执行文件");
    if (b.length >= 8
        && Arrays.equals(Arrays.copyOf(b, 8), new byte[] {(byte) 137, 80, 78, 71, 13, 10, 26, 10}))
      return "image/png";
    if (b.length >= 3 && (b[0] & 255) == 255 && (b[1] & 255) == 216 && (b[2] & 255) == 255)
      return "image/jpeg";
    if (b.length >= 5 && new String(b, 0, 5, StandardCharsets.US_ASCII).equals("%PDF-"))
      return "application/pdf";
    if (b.length >= 4
        && b[0] == 80
        && b[1] == 75
        && ((b[2] == 3 && b[3] == 4) || (b[2] == 5 && b[3] == 6) || (b[2] == 7 && b[3] == 8)))
      return "application/zip";
    try {
      String text =
          StandardCharsets.UTF_8
              .newDecoder()
              .onMalformedInput(CodingErrorAction.REPORT)
              .onUnmappableCharacter(CodingErrorAction.REPORT)
              .decode(ByteBuffer.wrap(b))
              .toString();
      if (text.chars().noneMatch(c -> c == 0 || c < 9 || (c > 13 && c < 32))) return "text/plain";
    } catch (CharacterCodingException ignored) {
    }
    throw new Problem(415, "FILE_TYPE_NOT_ALLOWED", "只允许PNG、JPEG、PDF、UTF-8文本或ZIP");
  }

  public Map<String, Object> row(String id) {
    var rows = db.queryForList("SELECT * FROM file_info WHERE id=?", id);
    if (rows.isEmpty()) throw new Problem(404, "FILE_NOT_FOUND", "文件不存在");
    return rows.get(0);
  }

  public void requireOwned(String id, String owner) {
    if (!row(id).get("owner_address").equals(owner)) throw Problem.forbidden();
  }

  public List<Map<String, Object>> manifest(List<String> ids, String owner) {
    if (new HashSet<>(ids).size() != ids.size()) throw Problem.bad("文件ID不可重复");
    return ids.stream()
        .sorted()
        .map(
            id -> {
              requireOwned(id, owner);
              return Values.fields("fileId", id, "sha256", row(id).get("sha256"));
            })
        .toList();
  }

  public Path path(String id) {
    if (!id.matches("[a-f0-9-]{36}")) throw new Problem(404, "FILE_NOT_FOUND", "文件不存在");
    return storage.resolve(id);
  }

  public Map<String, Object> readable(String id, String user) {
    var f = row(id);
    if (f.get("owner_address").equals(user)) return f;
    Long allowed =
        db.queryForObject(
            "SELECT COUNT(*) FROM file_link l JOIN task_info t ON t.id=l.task_id WHERE l.file_id=?"
                + " AND ((l.kind='TASK' AND t.record_status='PUBLISHED') OR t.publisher=? OR"
                + " t.worker=?)",
            Long.class,
            id,
            user,
            user);
    if (allowed == 0) throw Problem.forbidden();
    return f;
  }

  public void link(List<String> ids, String taskId, String kind, String recordId) {
    for (String id : ids)
      db.update(
          "INSERT INTO file_link(file_id,task_id,kind,record_id) VALUES(?,?,?,?)",
          id,
          taskId,
          kind,
          recordId);
  }
}
