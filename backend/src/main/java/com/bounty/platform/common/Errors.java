package com.bounty.platform.common;

import org.slf4j.LoggerFactory;
import org.springframework.dao.*;
import org.springframework.http.ResponseEntity;
import org.springframework.http.converter.HttpMessageNotReadableException;
import org.springframework.web.bind.MethodArgumentNotValidException;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.method.annotation.HandlerMethodValidationException;
import org.springframework.web.multipart.MaxUploadSizeExceededException;

@RestControllerAdvice
public class Errors {
  @ExceptionHandler(Problem.class)
  ResponseEntity<Api<Void>> problem(Problem e) {
    return ResponseEntity.status(e.status).body(Api.error(e.code, e.getMessage()));
  }

  @ExceptionHandler({
    MethodArgumentNotValidException.class,
    HandlerMethodValidationException.class,
    HttpMessageNotReadableException.class,
    org.springframework.web.method.annotation.MethodArgumentTypeMismatchException.class,
    org.springframework.web.bind.MissingServletRequestParameterException.class,
    org.springframework.web.multipart.support.MissingServletRequestPartException.class
  })
  ResponseEntity<Api<Void>> invalid(Exception e) {
    return ResponseEntity.badRequest().body(Api.error("VALIDATION_ERROR", "请求参数格式或内容不符合接口约定"));
  }

  @ExceptionHandler(MaxUploadSizeExceededException.class)
  ResponseEntity<Api<Void>> size(Exception e) {
    return ResponseEntity.status(413).body(Api.error("FILE_TOO_LARGE", "文件不得超过10MiB"));
  }

  @ExceptionHandler(DuplicateKeyException.class)
  ResponseEntity<Api<Void>> duplicate(Exception e) {
    return ResponseEntity.status(409).body(Api.error("STATE_CONFLICT", "记录重复或状态冲突，请刷新后重试"));
  }

  @ExceptionHandler(Exception.class)
  ResponseEntity<Api<Void>> other(Exception e) {
    var body = Api.error("INTERNAL_ERROR", "服务暂时无法完成请求");
    LoggerFactory.getLogger(Errors.class)
        .error("Request failed [{}] {}", body.requestId(), e.getClass().getName());
    return ResponseEntity.internalServerError().body(body);
  }
}
