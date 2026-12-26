package com.bounty.platform.api;

import com.bounty.platform.auth.*;
import com.bounty.platform.common.*;
import com.bounty.platform.config.NetworkConfig;
import com.bounty.platform.file.FileService;
import com.bounty.platform.task.TaskService;
import jakarta.validation.Valid;
import java.nio.charset.StandardCharsets;
import java.util.*;
import org.springframework.core.io.FileSystemResource;
import org.springframework.http.*;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MultipartFile;

@RestController
@RequestMapping("/api")
public class PlatformController {
  private final AuthService auth;
  private final Identity identity;
  private final NetworkConfig network;
  private final FileService files;
  private final TaskService tasks;
  private final JdbcTemplate db;

  public PlatformController(
      AuthService auth,
      Identity identity,
      NetworkConfig network,
      FileService files,
      TaskService tasks,
      JdbcTemplate db) {
    this.auth = auth;
    this.identity = identity;
    this.network = network;
    this.files = files;
    this.tasks = tasks;
    this.db = db;
  }

  @GetMapping("/health")
  public Api<?> health() {
    return Api.ok(
        Values.fields(
            "status", "UP", "network", network.chainId, "transactionVerification", "IMPLEMENTED"));
  }

  @GetMapping("/config/network")
  public Api<?> network() {
    return Api.ok(network.view());
  }

  @PostMapping("/auth/challenge")
  public Api<?> challenge(
      @Valid @RequestBody Requests.Challenge in,
      @RequestHeader(value = "Origin", required = false) String origin) {
    return Api.ok(auth.challenge(in.walletAddress(), in.chainId(), origin));
  }

  @PostMapping("/auth/login")
  public Api<?> login(
      @Valid @RequestBody Requests.Login in,
      @RequestHeader(value = "Origin", required = false) String origin) {
    return Api.ok(auth.login(in.challengeId(), in.signature(), origin));
  }

  @GetMapping("/user/profile")
  public Api<?> profile() {
    return Api.ok(auth.profile(identity.required()));
  }

  @PatchMapping("/user/profile")
  public Api<?> profile(@RequestBody Map<String, Object> input) {
    String user = identity.required();
    if (input == null
        || input.isEmpty()
        || !Set.of("nickname", "avatarFileId", "bio").containsAll(input.keySet()))
      throw Problem.bad("资料字段错误");
    var current = auth.profile(user);
    for (String key : List.of("nickname", "bio"))
      if (input.containsKey(key)) {
        if (!(input.get(key) instanceof String text)
            || text.length() > (key.equals("nickname") ? 32 : 500)
            || (key.equals("nickname") && text.isBlank())) throw Problem.bad("资料内容或长度错误");
        current.put(key, text);
      }
    if (input.containsKey("avatarFileId")) {
      Object avatar = input.get("avatarFileId");
      if (avatar != null) {
        if (!(avatar instanceof String)) throw Problem.bad("头像文件ID错误");
        files.requireOwned((String) avatar, user);
        if (!files.row((String) avatar).get("content_type").toString().startsWith("image/"))
          throw Problem.bad("头像须为图片");
      }
      current.put("avatarFileId", avatar);
    }
    db.update(
        "UPDATE app_user SET nickname=?,avatar_file_id=?,bio=? WHERE wallet_address=?",
        current.get("nickname"),
        current.get("avatarFileId"),
        current.get("bio"),
        user);
    return Api.ok(auth.profile(user));
  }

  @PostMapping("/files")
  @ResponseStatus(HttpStatus.CREATED)
  public Api<?> upload(@RequestPart("file") MultipartFile file) throws Exception {
    return Api.ok(files.upload(identity.required(), file));
  }

  @GetMapping("/files/{id}/content")
  public ResponseEntity<?> content(@PathVariable String id) {
    var row = files.readable(id, identity.required());
    var resource = new FileSystemResource(files.path(id));
    if (!resource.exists()) throw new Problem(404, "FILE_NOT_FOUND", "文件内容不存在");
    return ResponseEntity.ok()
        .contentType(MediaType.parseMediaType((String) row.get("content_type")))
        .header(
            HttpHeaders.CONTENT_DISPOSITION,
            ContentDisposition.attachment()
                .filename((String) row.get("original_name"), StandardCharsets.UTF_8)
                .build()
                .toString())
        .body(resource);
  }

  @PostMapping("/tasks")
  @ResponseStatus(HttpStatus.CREATED)
  public Api<?> create(@Valid @RequestBody Requests.TaskWrite in) {
    return Api.ok(tasks.create(identity.required(), in));
  }

  @GetMapping("/tasks")
  public Api<?> list(@RequestParam Map<String, String> query) {
    return Api.ok(tasks.list(identity.optional(), query));
  }

  @GetMapping("/tasks/{id}")
  public Api<?> detail(@PathVariable String id) {
    return Api.ok(tasks.detail(id, identity.optional()));
  }

  @PutMapping("/tasks/{id}")
  public Api<?> update(@PathVariable String id, @Valid @RequestBody Requests.TaskUpdate in) {
    return Api.ok(tasks.update(id, identity.required(), in));
  }

  @PostMapping("/tasks/{id}/submissions")
  @ResponseStatus(HttpStatus.CREATED)
  public Api<?> submission(@PathVariable String id, @Valid @RequestBody Requests.Submission in) {
    return Api.ok(
        tasks.snapshot(
            id,
            identity.required(),
            "SUBMISSION",
            in.description(),
            in.repositoryUrl(),
            in.fileIds()));
  }

  @GetMapping("/tasks/{id}/submissions")
  public Api<?> submissions(@PathVariable String id) {
    return Api.ok(tasks.snapshots(id, identity.required(), "SUBMISSION"));
  }

  @PostMapping("/tasks/{id}/disputes")
  @ResponseStatus(HttpStatus.CREATED)
  public Api<?> dispute(@PathVariable String id, @Valid @RequestBody Requests.Evidence in) {
    return Api.ok(
        tasks.snapshot(id, identity.required(), "EVIDENCE", in.reason(), null, in.fileIds()));
  }

  @GetMapping("/tasks/{id}/disputes")
  public Api<?> disputes(@PathVariable String id) {
    return Api.ok(tasks.snapshots(id, identity.required(), "EVIDENCE"));
  }

  @PostMapping("/tasks/{id}/transactions")
  @ResponseStatus(HttpStatus.ACCEPTED)
  public Api<?> register(@PathVariable String id, @Valid @RequestBody Requests.Transaction in) {
    return Api.ok(tasks.register(id, identity.required(), in));
  }

  @GetMapping("/tasks/{id}/transactions/{hash}")
  public Api<?> transaction(@PathVariable String id, @PathVariable String hash) {
    return Api.ok(tasks.transaction(id, identity.required(), hash));
  }
}
