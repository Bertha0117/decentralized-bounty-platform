package com.bounty.platform.blockchain;

import java.util.*;
import org.web3j.abi.datatypes.*;
import org.web3j.protocol.core.methods.response.Log;

/** All operations are read-only JSON-RPC calls. */
public interface ChainClient {
  long head();

  Header header(long block);

  List<Log> logs(long from, long to, List<String> addresses);

  Optional<Transaction> transaction(String hash);

  Optional<Receipt> receipt(String hash);

  List<Type> call(String address, Function function, long block);

  String balance(String address, long block);

  record Header(long number, String hash, long timestamp) {}

  record Transaction(
      String hash, String from, String to, String input, Long block, String blockHash) {}

  record Receipt(String hash, boolean success, long block, String blockHash, List<Log> logs) {}
}
