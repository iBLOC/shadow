import 'dart:io';
import 'package:file_picker/file_picker.dart';

import '../../services/error_reporter.dart';

class FileInputHandler {
  Future<File?> pickFile({List<String>? allowedExtensions}) async {
    try {
      FilePickerResult? result = await FilePicker.platform.pickFiles(
        type: allowedExtensions != null ? FileType.custom : FileType.any,
        allowedExtensions: allowedExtensions,
        withData: false,
        withReadStream: false,
      );

      if (result != null && result.files.single.path != null) {
        return File(result.files.single.path!);
      }
      return null;
    } catch (e) {
      ErrorReporter.report(
        tag: 'file_input_handler',
        error: e,
        summary: '选文件失败',
      );
      return null;
    }
  }

  Future<List<File>> pickMultipleFiles({List<String>? allowedExtensions}) async {
    try {
      FilePickerResult? result = await FilePicker.platform.pickFiles(
        type: allowedExtensions != null ? FileType.custom : FileType.any,
        allowedExtensions: allowedExtensions,
        allowMultiple: true,
        withData: false,
        withReadStream: false,
      );

      if (result != null) {
        return result.files
            .where((f) => f.path != null)
            .map((f) => File(f.path!))
            .toList();
      }
      return [];
    } catch (e) {
      ErrorReporter.report(
        tag: 'file_input_handler',
        error: e,
        summary: '选多个文件失败',
      );
      return [];
    }
  }
}
